const assert = require("node:assert/strict");
const { test } = require("node:test");
const nodemailer = require("nodemailer");

test("email-changed mail escapes HTML in the new address and keeps the text part intact", async (t) => {
  const sent = [];
  t.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (message) => {
      sent.push(message);
    },
  }));

  const previousHost = process.env.SMTP_HOST;
  process.env.SMTP_HOST = "smtp.test.local";
  try {
    const mailer = require("../src/utils/mailer");
    const hostile = `bad<script>alert("x")</script>&'@example.com`;
    await mailer.sendEmailChangedMail("old@example.com", hostile);

    assert.equal(sent.length, 1);
    const [mail] = sent;
    assert.ok(
      mail.html.includes(
        "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;@example.com",
      ),
    );
    assert.ok(!mail.html.includes("<script>"));
    assert.ok(mail.text.includes(hostile));
  } finally {
    if (previousHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = previousHost;
  }
});
