"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main>
      <h1>Unable to display the library</h1>
      <p>Check saved files before retrying a transfer.</p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
