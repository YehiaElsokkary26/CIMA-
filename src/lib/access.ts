// Visitors can look around and open a shared link; anything personal, and
// anything that changes data, needs an account.
const OPEN = [/^\/(home|explore|events|rules|terms|privacy)\/?$/, /^\/film\/[^/]+\/?$/, /^\/profile\/(?!me(\/|$))[^/]+\/?$/]

export const needsAccount = (pathname: string) => !OPEN.some((page) => page.test(pathname))
