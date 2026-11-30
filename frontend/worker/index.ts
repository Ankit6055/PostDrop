// Forwards /api/* to the postdrop-api Worker over a service binding, so the
// frontend and API share one origin (first-party auth cookies, no CORS).
export default {
  fetch(request, env) {
    return env.API.fetch(request)
  },
} satisfies ExportedHandler<Env>
