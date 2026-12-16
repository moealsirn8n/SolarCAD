import assert from 'node:assert/strict';

const url = 'http://web';
assert.match(await (await fetch(url)).text(), /SolarCAD/);
for (const sheet of ['roof-layout', 'single-line']) {
  const res = await fetch(url + '/reference/' + sheet + '.svg');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /svg/);
  assert.match(await res.text(), /<svg/);
}
const health = await fetch(url + '/api/v1/health/live');
if (process.argv[2] === 'offline') {
  assert.ok([502, 503, 504].includes(health.status), 'Web must serve sheets and report the API outage');
} else {
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { data: { service: 'solarcad-api', status: 'ok' } });
}
console.log('Web, reference sheets and API proxy verified (' + (process.argv[2] ?? 'online') + ').');
