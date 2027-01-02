import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/core/auth/AuthProvider";
import { buildAccentBootstrapScript } from "@/core/theme/accent-presets";
import "katex/dist/katex.min.css";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  title: "unidesk — AI Academy Desk",
  description:
    "학원 보조 AI 데스크. 학생 통합 관리, 참조 디자인 만능 템플릿, 시험지 타이핑 및 2-Pass 쌍둥이 변형 출제, 카카오톡 자동 발송.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: buildAccentBootstrapScript() }} />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Noto+Serif+KR:wght@400;600;700&display=swap"
        />
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-screen bg-white text-black antialiased selection:bg-accent selection:text-accent-fg">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
