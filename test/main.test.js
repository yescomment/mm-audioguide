const { test } = require('node:test');
const assert = require('node:assert/strict');
const twilio = require('twilio');
const handler = require('../api/main');

const host = 'audioguide.mmm.museum';
const AccountSid = process.env.TWILIO_ACCOUNT_SID = 'AC' + '1'.repeat(32);
const token = process.env.TWILIO_AUTH_TOKEN = 'test-token';
const CallSid = 'CA' + '2'.repeat(32);

function simulate(t) {
  const limits = [];
  t.mock.method(twilio.RequestClient.prototype, 'request', async ({ data, uri }) => {
    assert.ok(uri.endsWith('/Calls/' + CallSid + '.json'));
    limits.push(data.TimeLimit);
    return { statusCode: 200, body: '{}' };
  });
  return limits;
}

async function request(url, params = {}, signed = true) {
  const body = { AccountSid, CallSid, ...params };
  const headers = { host };
  if (signed) headers['x-twilio-signature'] =
    twilio.getExpectedTwilioSignature(token, 'https://' + host + url, body);
  return handler({ method: 'POST', headers, url, body }, {
    setHeader() {},
    send: xml => xml,
    status: code => ({ end: () => code }),
  });
}

function next(xml) {
  return xml.match(/<Redirect>([^<]+)/)[1].replaceAll('&amp;', '&');
}

test('hang up after 20 consecutive welcome prompts', async t => {
  const limits = simulate(t);
  let xml = await request('/api/main');
  for (let i = 0; i < 20; i++) {
    assert.match(xml, /welcome.mp3/);
    xml = await request(next(xml));
  }
  assert.match(xml, /<Response><Hangup\/>/);
  assert.deepEqual(limits, [3600]);
});

test('keypad input on the last welcome resets the count', async t => {
  simulate(t);
  const play = await request('/api/main?welcomes=20', { Digits: '1' });
  assert.match(play, /2024\/1.mp3/);
  assert.equal(next(await request(next(play))), '/api/main?welcomes=1');
});

test('invalid digits also reset the count', async t => {
  simulate(t);
  const retry = await request('/api/main?welcomes=20', { Digits: '999' });
  assert.equal(next(await request(next(retry))), '/api/main?welcomes=1');
});

test('777 extends the parent call and restores its original limit on return', async t => {
  const limits = simulate(t);
  const dial = await request(next(await request('/api/main')), { Digits: '777' });
  assert.match(dial, /<Dial action="\/api\/main\?afterDial=1"/);
  const returned = await request('/api/main?afterDial=1');
  assert.equal(next(await request(next(returned))), '/api/main?welcomes=1');
  assert.deepEqual(limits, [14400, 3600]);
});

test('hang up if Twilio rejects the restored limit', async t => {
  t.mock.method(twilio.RequestClient.prototype, 'request', async () => {
    throw Object.assign(new Error(), { code: 13216 });
  });
  assert.match(await request('/api/main?afterDial=1'), /<Response><Hangup\/>/);
});

test('unsigned requests cannot change limits', async t => {
  const limits = simulate(t);
  assert.equal(await request('/api/main', { Digits: '777' }, false), 403);
  assert.deepEqual(limits, []);
});
