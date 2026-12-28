/// <reference types="node" />
// Unit tests for lib/local-signed-url.ts. Run: node --test lib/local-signed-url.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { localGatewayOrigin, reachableLocalSignedUrl } from './local-signed-url.ts';

const SIGNED =
  'http://kong:8000/storage/v1/object/sign/item-images/u/a.jpg?token=eyJhbGciOiJIUzI1NiJ9.e30.sig';
const RENDER =
  'http://kong:8000/storage/v1/render/image/sign/item-images/u/a.jpg?token=abc&width=300&quality=70';

test('swaps only the kong origin for the LAN gateway, keeping path, token and query', () => {
  assert.equal(
    reachableLocalSignedUrl(SIGNED, 'http://192.168.0.146:54321', true),
    'http://192.168.0.146:54321/storage/v1/object/sign/item-images/u/a.jpg?token=eyJhbGciOiJIUzI1NiJ9.e30.sig',
  );
  assert.equal(
    reachableLocalSignedUrl(RENDER, 'http://127.0.0.1:54321', true),
    'http://127.0.0.1:54321/storage/v1/render/image/sign/item-images/u/a.jpg?token=abc&width=300&quality=70',
  );
});

test('never rewrites outside a development build', () => {
  assert.equal(reachableLocalSignedUrl(SIGNED, 'http://192.168.0.146:54321', false), SIGNED);
});

test('never rewrites a production or non-kong URL', () => {
  const prod = 'https://abcd.supabase.co/storage/v1/object/sign/item-images/a.jpg?token=t';
  assert.equal(reachableLocalSignedUrl(prod, 'http://192.168.0.146:54321', true), prod);
  assert.equal(reachableLocalSignedUrl(prod, 'https://abcd.supabase.co', true), prod);
  const lookalike = 'http://kong:8000.evil.example/storage/v1/object/sign/a?token=t';
  assert.equal(reachableLocalSignedUrl(lookalike, 'http://192.168.0.146:54321', true), lookalike);
  const otherPort = 'http://kong:9000/storage/v1/object/sign/a?token=t';
  assert.equal(reachableLocalSignedUrl(otherPort, 'http://192.168.0.146:54321', true), otherPort);
});

test('leaves kong URLs alone when the app is not on a local gateway', () => {
  assert.equal(reachableLocalSignedUrl(SIGNED, 'https://abcd.supabase.co', true), SIGNED);
  assert.equal(reachableLocalSignedUrl(SIGNED, 'http://203.0.113.5:54321', true), SIGNED);
  assert.equal(reachableLocalSignedUrl(SIGNED, undefined, true), SIGNED);
  assert.equal(reachableLocalSignedUrl(SIGNED, 'not a url', true), SIGNED);
});

test('localGatewayOrigin accepts only http loopback and private-LAN hosts', () => {
  assert.equal(localGatewayOrigin('http://127.0.0.1:54321'), 'http://127.0.0.1:54321');
  assert.equal(localGatewayOrigin('http://localhost:54321/'), 'http://localhost:54321');
  assert.equal(localGatewayOrigin('http://10.0.0.4:54321'), 'http://10.0.0.4:54321');
  assert.equal(localGatewayOrigin('http://172.20.1.2:54321'), 'http://172.20.1.2:54321');
  assert.equal(localGatewayOrigin('http://172.32.1.2:54321'), null);
  assert.equal(localGatewayOrigin('https://192.168.0.146:54321'), null);
  assert.equal(localGatewayOrigin('http://8.8.8.8'), null);
});
