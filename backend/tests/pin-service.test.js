const test = require("node:test");
const assert = require("node:assert/strict");

const { lookupPin } = require("../src/services/pinService");

const realFetch = globalThis.fetch;

const stub = (handler) => {
  globalThis.fetch = async (url, options) => {
    const body = handler(String(url));
    if (body === "network") throw new Error("offline");
    return {
      ok: body.status >= 200 && body.status < 300,
      status: body.status,
      json: async () => body.json,
      url: String(url),
      options,
    };
  };
};

const indiaPostOk = { status: 200, json: [{ Status: "Success", PostOffice: [{ Region: "Kochi", District: "Ernakulam", State: "Kerala" }] }] };
const indiaPostMissing = { status: 200, json: [{ Status: "Error", PostOffice: null }] };
const dharunOk = { status: 200, json: { data: { state: "Kerala", district: "Ernakulam", region: "Kochi" } } };
const dharunMissing = { status: 404, json: { error: "not found" } };

test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test("a known PIN returns its state from India Post", async () => {
  stub(() => indiaPostOk);
  const info = await lookupPin("682031");
  assert.deepEqual(info, { pin: "682031", city: "Kochi", district: "Ernakulam", state: "Kerala" });
});

test("a PIN India Post does not know is rejected without asking the fallback", async () => {
  const calls = [];
  stub((url) => {
    calls.push(url);
    return indiaPostMissing;
  });
  await assert.rejects(lookupPin("670089"), /not found/i);
  assert.equal(calls.length, 1);
});

test("an India Post outage falls back to the second directory", async () => {
  stub((url) => (url.includes("postalpincode") ? "network" : dharunOk));
  const info = await lookupPin("682032");
  assert.equal(info.state, "Kerala");
  assert.equal(info.district, "Ernakulam");
});

test("both directories down is a reachability error, not a bad PIN", async () => {
  stub(() => "network");
  await assert.rejects(lookupPin("682033"), (err) => err.status === 502);
});

test("a malformed PIN never reaches a directory", async () => {
  const calls = [];
  stub((url) => {
    calls.push(url);
    return indiaPostOk;
  });
  await assert.rejects(lookupPin("68203"), (err) => err.status === 400);
  assert.equal(calls.length, 0);
});

test("the fallback rejecting the PIN still reports it as missing", async () => {
  stub((url) => (url.includes("postalpincode") ? { status: 503, json: null } : dharunMissing));
  await assert.rejects(lookupPin("999999"), (err) => err.status === 404);
});

test("a known PIN is served from cache on repeat lookups", async () => {
  let calls = 0;
  stub(() => {
    calls += 1;
    return indiaPostOk;
  });
  await lookupPin("682034");
  await lookupPin("682034");
  assert.equal(calls, 1);
});

test("not-found PINs are cached", async () => {
  let calls = 0;
  stub(() => {
    calls += 1;
    return indiaPostMissing;
  });
  await assert.rejects(lookupPin("682035"), /not found/i);
  await assert.rejects(lookupPin("682035"), /not found/i);
  assert.equal(calls, 1);
});

test("concurrent lookups for one PIN share a single directory call", async () => {
  let calls = 0;
  stub(() => {
    calls += 1;
    return indiaPostOk;
  });
  const [first, second] = await Promise.all([
    lookupPin("682036"),
    lookupPin("682036"),
  ]);
  assert.equal(first.state, "Kerala");
  assert.equal(second.state, "Kerala");
  assert.equal(calls, 1);
});

test("a directory outage is not cached", async () => {
  let calls = 0;
  stub(() => {
    calls += 1;
    return "network";
  });
  await assert.rejects(lookupPin("682037"), (err) => err.status === 502);
  await assert.rejects(lookupPin("682037"), (err) => err.status === 502);
  assert.equal(calls, 4, "each attempt asks both directories again");
});

test("the cache is bounded and evicts the oldest PIN", async () => {
  let calls = 0;
  stub(() => {
    calls += 1;
    return indiaPostOk;
  });
  const pins = Array.from({ length: 501 }, (_, i) => String(100000 + i));
  for (const pin of pins) await lookupPin(pin);
  assert.equal(calls, 501);
  await lookupPin(pins[0]);
  assert.equal(calls, 502, "oldest entry was evicted");
  await lookupPin(pins[500]);
  assert.equal(calls, 502, "newest entry is still cached");
});
