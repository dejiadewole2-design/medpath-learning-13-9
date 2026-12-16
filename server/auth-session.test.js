import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAuthPayload } from './auth-session.js';

test('normalizes flat Supabase token response', () => {
  const out = normalizeAuthPayload({access_token:'access',refresh_token:'refresh-token-long-enough',expires_in:3600,user:{id:'u'}});
  assert.equal(out.session.access_token,'access');
  assert.equal(out.session.refresh_token,'refresh-token-long-enough');
  assert.equal(out.user.id,'u');
});

test('normalizes nested session response', () => {
  const out = normalizeAuthPayload({user:{id:'u'},session:{accessToken:'access',refreshToken:'refresh-token-long-enough',expiresIn:120}});
  assert.equal(out.session.access_token,'access');
  assert.equal(out.session.refresh_token,'refresh-token-long-enough');
  assert.equal(out.session.expires_in,120);
});

test('does not invent missing renewal tokens', () => {
  const out = normalizeAuthPayload({access_token:'access'});
  assert.equal(out.session.refresh_token,'');
});

test('accepts a short legacy opaque refresh token without changing it', () => {
  const out = normalizeAuthPayload({access_token:'access',refresh_token:'a1b2c3d4e5f6',user:{id:'u'}});
  assert.equal(out.session.refresh_token,'a1b2c3d4e5f6');
});

test('normalizes expiry timestamps expressed in milliseconds', () => {
  const out = normalizeAuthPayload({access_token:'access',refresh_token:'renew',expires_at:1900000000000});
  assert.equal(out.session.expires_at,1900000000);
});
