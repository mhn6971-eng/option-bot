import type { ReactNode } from 'react';
export default function Document({ children }: { children: ReactNode }) {
  return (
    <html dir="rtl" lang="fa">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0F766E" />
        <meta
          name="description"
          content="پایش بازار اختیار معامله، مدیریت ریسک و اجرای آزمایشی استراتژی‌ها با داده‌های عمومی بازار"
        />
        <meta name="referrer" content="no-referrer" />
        <title>ربات آپشن</title>
      </head>
      <body>{children}</body>
    </html>
  );
}
