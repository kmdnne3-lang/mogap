#!/usr/bin/env python3
"""Set GitHub Actions repo secrets for MoGap APK signing."""
import base64
import json
import os
import sys
import urllib.request
from nacl import encoding, public

GH = open('/home/z/my-project/.gh_token').read().strip()
REPO = 'kmdnne3-lang/mogap'
API = f'https://api.github.com/repos/{REPO}'

def api(method, path, body=None):
    req = urllib.request.Request(f'https://api.github.com{path}', method=method,
        headers={'Authorization': f'token {GH}', 'Accept': 'application/vnd.github+json',
                 'Content-Type': 'application/json'},
        data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req) as r:
            data = r.read()
            return r.status, json.loads(data) if data else {}
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

# 1. get repo public key
st, pk = api('GET', f'/repos/{REPO}/actions/secrets/public-key')
if st != 200:
    print('public-key failed:', st, pk); sys.exit(1)
key = public.PublicKey(pk['key'].encode(), encoding.Base64Encoder())
sealed = public.SealedBox(key)

def put_secret(name, raw):
    enc = sealed.encrypt(raw.encode())
    st, r = api('PUT', f'/repos/{REPO}/actions/secrets/{name}',
                {'encrypted_value': base64.b64encode(enc).decode(), 'key_id': pk['key_id']})
    print(f'{name}: HTTP {st}')
    return st == 201 or st == 204

creds = json.load(open('/tmp/mogap_ks.json'))
ks_b64 = base64.b64encode(open('/tmp/mogap-release.keystore', 'rb').read()).decode()

ok = True
ok &= put_secret('ANDROID_KEYSTORE_B64', ks_b64)
ok &= put_secret('ANDROID_KEYSTORE_PASS', creds['storePass'])
ok &= put_secret('ANDROID_KEY_ALIAS', creds['keyAlias'])
ok &= put_secret('ANDROID_KEY_PASS', creds['keyPass'])
print('ALL OK' if ok else 'SOME FAILED')
