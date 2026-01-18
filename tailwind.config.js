/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}"
  ],
  theme: {
    extend: {
      boxShadow: {
        sm: "0 1px 2px rgba(2,6,23,.06)",
        md: "0 10px 30px rgba(2,6,23,.08)"
      }
    },
  },
  plugins: [],
};
