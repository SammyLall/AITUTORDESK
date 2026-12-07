/** @type {import('next').NextConfig} */
module.exports = {
  async rewrites() {
    return { beforeFiles: [
      { source: "/", destination: "/index.html" },
      { source: "/app", destination: "/app/index.html" },
    ] };
  },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    ] }];
  },
};
