/** @type {import('next').NextConfig} */
module.exports = {
  async rewrites() {
    return { beforeFiles: [
      { source: "/", destination: "/index.html" },
      { source: "/app", destination: "/app/index.html" },
    ] };
  },
  async redirects() {
    // Send visitors on the old vercel.app address to the main domain. API routes stay put, so Stripe's webhook keeps working.
    return [{ source: "/", has: [{ type: "host", value: "tutor-desk-uk.vercel.app" }], destination: "https://www.aitutordesk.co.uk/", permanent: true },
      { source: "/:path((?!api/).*)", has: [{ type: "host", value: "tutor-desk-uk.vercel.app" }],
      destination: "https://www.aitutordesk.co.uk/:path", permanent: true }];
  },
  async headers() {
    return [{ source: "/admin.html", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "no-store" }] },
      { source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    ] }];
  },
};
