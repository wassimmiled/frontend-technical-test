// Starts the API calls the current page is certain to need as soon as the HTML is parsed, in parallel with the
// JavaScript download/hydration. The app (src/lib/api.ts) picks the responses up instead of re-requesting them.
// Plain ES5, no dependencies, same-origin script (allowed by the CSP). Any failure falls back to a normal fetch.
(function () {
  try {
    var s = document.currentScript
    if (!s || !window.fetch) return
    var api = s.getAttribute('data-api')
    var uid = s.getAttribute('data-user')
    if (!api || !/^\d{1,9}$/.test(uid || '')) return

    var path = location.pathname.replace(/\/$/, '') || '/'
    var wanted = ['/conversations/' + uid]
    var conv = path.match(/^\/conversations\/(\d{1,9})$/)
    if (conv) wanted.push('/messages/' + conv[1])
    if (path === '/new') wanted.push('/users')

    var stash = (window.__earlyFetch = {})
    wanted.forEach(function (p) {
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null
      var timer = setTimeout(function () {
        if (ctrl) ctrl.abort()
      }, 8000)
      var promise = fetch(api + p, ctrl ? { signal: ctrl.signal } : undefined).then(
        function (r) {
          clearTimeout(timer)
          return r
        },
        function (e) {
          clearTimeout(timer)
          throw e
        }
      )
      promise.catch(function () {})
      stash[p] = { at: Date.now(), promise: promise }
    })
  } catch (e) {}
})()
