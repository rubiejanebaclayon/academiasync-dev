import { proxyRequest } from 'h3'

export default defineEventHandler((event) => {
  const incomingUrl = getRequestURL(event)
  const backendPath = incomingUrl.pathname.replace(/^\/backend-api/, '')
  const target = `https://academiasync-dev.onrender.com${backendPath}${incomingUrl.search}`

  return proxyRequest(event, target)
})