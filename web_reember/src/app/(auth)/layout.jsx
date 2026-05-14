export default function AuthLayout({ children }) {
  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_bottom_left,#F27F55_20%,#FFF_50%,#4E82F4_90%)] flex items-center justify-center p-4">
      { children }
    </div >
  );
}