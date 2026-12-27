"""Browser test against a stand-in Supabase. It checks the app, not the real Supabase service."""
import json, os, subprocess, sys, time, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

class Mock(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, body, code=200):
        self.send_response(code)
        for k, v in [('Access-Control-Allow-Origin', '*'), ('Access-Control-Allow-Headers', '*'),
                     ('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH'), ('Content-Type', 'application/json')]:
            self.send_header(k, v)
        self.end_headers(); self.wfile.write(json.dumps(body).encode())
    def do_OPTIONS(self): self.send({})
    def body(self): return json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))) or b'{}')
    def do_POST(self):
        b = self.body()
        if 'signup' in self.path: return self.send({'id': 'u1'})
        if 'grant_type=password' in self.path:
            if b['password'] != 'correct-password': return self.send({'error_code': 'invalid_credentials'}, 400)
            return self.send({'access_token': 'a', 'refresh_token': 'r', 'expires_in': 3600, 'user': {'id': 'u1'}})
        self.send({})
    def do_PUT(self): self.body(); self.send({})
    def do_PATCH(self): self.body(); self.send([])
    def do_GET(self):
        if 'profiles' in self.path: return self.send([{'display_name': 'Test User', 'account_type': 'provider', 'created_at': '2026-12-27T10:00:00Z'}])
        if 'providers' in self.path: return self.send([{'status': 'unverified', 'kind': 'workshop'}])
        self.send([])

mock = ThreadingHTTPServer(('127.0.0.1', 54321), Mock)
threading.Thread(target=mock.serve_forever, daemon=True).start()
env = {**os.environ, 'SUPABASE_URL': 'http://127.0.0.1:54321', 'SUPABASE_ANON_KEY': 'test'}
app = subprocess.Popen(['node', 'scripts/build.mjs', '--serve'], env=env, stdout=subprocess.PIPE)
while b'localhost:5173' not in app.stdout.readline(): pass
shots = os.environ.get('SHOTS', '/tmp/shots'); os.makedirs(shots, exist_ok=True)
base, problems = 'http://localhost:5173', []
def expect(c, label):
    print(('pass: ' if c else 'FAIL: ') + label)
    if not c: problems.append(label)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for locale in ('en', 'ar'):
            page = browser.new_page(viewport={'width': 360, 'height': 780}, locale=locale)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Content Security' in m.text else None)
            for path in ('/', '/signup', '/login', '/forgot', '/reset', '/nope'):
                page.goto(base + path); page.wait_for_selector('h1')
                expect(page.evaluate('document.documentElement.scrollWidth') <= 360, f'{locale} {path} fits 360px')
                if path in ('/', '/signup'):
                    page.screenshot(path=f"{shots}/{locale}{path.replace('/', '-') or '-home'}.png", full_page=True)
            expect(page.evaluate('document.documentElement.dir') == ('rtl' if locale == 'ar' else 'ltr'), f'{locale} direction')
            expect(not errors, f'{locale} no script or CSP errors {errors}')
            page.close()
        page = browser.new_page(viewport={'width': 1280, 'height': 860}, locale='en-US')
        page.goto(base + '/'); page.screenshot(path=f'{shots}/desktop.png')
        page.click('text=Start for free'); page.wait_for_url('**/signup')
        page.click('button[type=submit]')
        expect(page.locator('[aria-invalid=true]').count() == 3, 'empty sign-up shows three field errors')
        page.click('text=Business'); expect(page.locator('input[name=organization_name]').count() == 1, 'business asks for organisation')
        for n, v in [('display_name', 'T'), ('organization_name', 'Org'), ('email', 't@example.test'), ('password', 'correct-password')]:
            page.fill(f'input[name={n}]', v)
        page.click('button[type=submit]'); page.wait_for_selector('text=Check your email')
        expect(True, 'sign-up asks to confirm email')
        page.goto(base + '/account'); page.wait_for_url('**/login'); expect(True, 'account requires login')
        page.fill('input[name=email]', 't@example.test'); page.fill('input[name=password]', 'wrong'); page.click('button[type=submit]')
        page.wait_for_selector('[role=alert]'); expect('incorrect' in page.inner_text('[role=alert]'), 'wrong password is explained')
        page.fill('input[name=password]', 'correct-password'); page.click('button[type=submit]'); page.wait_for_selector('text=Verification status')
        expect('Unverified' in page.inner_text('main'), 'provider sees unverified status')
        page.click('text=Save changes'); page.wait_for_selector('text=Changes saved'); expect(True, 'profile saves')
        page.click('header >> text=العربية'); expect(page.evaluate('document.documentElement.dir') == 'rtl', 'language switch flips direction')
        page.screenshot(path=f'{shots}/account-ar.png', full_page=True)
        page.click('text=تسجيل الخروج'); page.wait_for_url(base + '/'); expect(page.evaluate("localStorage.getItem('nota.session')") is None, 'logout clears session')
        page.goto(base + '/reset#access_token=abc&type=recovery'); page.wait_for_selector('input[name=password]')
        expect('access_token' not in page.url, 'recovery token removed from address bar')
        page.fill('input[name=password]', 'another-password'); page.click('form button[type=submit]'); page.wait_for_selector('[role=status]')
        expect(True, 'password reset completes')
        browser.close()
finally:
    app.terminate(); mock.shutdown()
    subprocess.run(['node', 'scripts/build.mjs'], check=True)  # leave dist/ without the test server's address
sys.exit(1 if problems else 0)
