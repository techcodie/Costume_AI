/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  // No remote images: the prototype's Unsplash thumbnails are gone on purpose.
  images: { remotePatterns: [] },
};
