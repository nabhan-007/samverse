const reportService = require("../services/reportService");

const send = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const sendFile = (fn) => async (req, res, next) => {
  try {
    const { buffer, contentType, filename } = await fn(req);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.end(buffer);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  sales: send((req) => reportService.salesReport(req.query)),
  salesExport: sendFile((req) => reportService.exportReport("sales", req.query)),
  dashboard: send((req) => reportService.dashboard(req.query)),
  ledgerExport: sendFile((req) => reportService.exportReport("ledger", req.query)),
};
