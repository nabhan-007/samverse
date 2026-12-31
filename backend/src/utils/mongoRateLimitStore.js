const RateLimitCounter = require("../models/rateLimitCounterModel");

class MongoRateLimitStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.windowMs = 60000;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  async increment(key) {
    const _id = `${this.prefix}${key}`;
    const now = new Date();
    const windowEnd = new Date(now.getTime() + this.windowMs);
    const update = [
      {
        $set: {
          totalHits: {
            $cond: [
              { $gt: ["$resetAt", now] },
              { $add: ["$totalHits", 1] },
              1,
            ],
          },
          resetAt: {
            $cond: [{ $gt: ["$resetAt", now] }, "$resetAt", windowEnd],
          },
        },
      },
    ];
    let doc;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        doc = await RateLimitCounter.findOneAndUpdate({ _id }, update, {
          upsert: true,
          returnDocument: "after",
          updatePipeline: true,
        });
        break;
      } catch (error) {
        // Two concurrent upserts can race on the _id; the second attempt hits
        // the existing row and updates it atomically.
        if (error?.code !== 11000 || attempt === 1) throw error;
      }
    }
    return { totalHits: doc.totalHits, resetTime: doc.resetAt };
  }

  async decrement(key) {
    await RateLimitCounter.updateOne(
      { _id: `${this.prefix}${key}`, totalHits: { $gt: 0 } },
      { $inc: { totalHits: -1 } },
    );
  }

  async resetKey(key) {
    await RateLimitCounter.deleteOne({ _id: `${this.prefix}${key}` });
  }

  async resetAll() {
    const escaped = this.prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    await RateLimitCounter.deleteMany({ _id: { $regex: `^${escaped}` } });
  }

  async get(key) {
    const doc = await RateLimitCounter.findById(`${this.prefix}${key}`).lean();
    // TTL deletion runs lazily, so an expired row may still exist.
    if (!doc || doc.resetAt <= new Date()) return undefined;
    return { totalHits: doc.totalHits, resetTime: doc.resetAt };
  }
}

module.exports = MongoRateLimitStore;
