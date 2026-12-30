export default {
  fetch(request) {
    const start = request.url.indexOf('/', 8)
    const rest = start < 0 ? '/' : request.url.slice(start)
    return new Response(null, {
      status: 308,
      headers: {
        Location: 'https://postdrop.stream' + rest,
        'Cache-Control': 'public, max-age=86400',
      },
    })
  },
}
