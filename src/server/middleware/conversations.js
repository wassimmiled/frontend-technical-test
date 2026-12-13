const fs = require('fs')
const path = require('path')

const dbPath = `${path.dirname(__filename)}/../db.json`
// Read on every request: a require() snapshot taken at startup never sees conversations created afterwards.
const readDb = () => JSON.parse(fs.readFileSync(dbPath, 'utf8'))

// FLAKY_RATE=0.3 makes ~30% of requests fail with a 503: a way to see the failure handling live.
const flakyRate = Number(process.env.FLAKY_RATE) || 0

// Need this middleware to catch some requests
// and return both conversations where userId is sender or recipient
module.exports = (req, res, next) => {
  if (flakyRate > 0 && Math.random() < flakyRate) {
    res.status(503).json({ error: 'Unavailable' })
    return
  }

  if (/conversations/.test(req.url) && req.method === 'GET') {
    const userId = req.query?.senderId
    const result = readDb()?.conversations?.filter(
      conv => conv.senderId == userId || conv.recipientId == userId
    )

    res.status(200).json(result)
    return
  }

  next()
}