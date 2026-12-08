export default function Root({ children }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <title>Waku on Parcel</title>
      </head>
      <body>{children}</body>
    </html>
  );
}
