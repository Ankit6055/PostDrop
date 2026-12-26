export default {
  fetch(request) {
    const { pathname, search } = new URL(request.url)
    return Response.redirect(`https://postdrop.stream${pathname}${search}`, 308)
  },
}
