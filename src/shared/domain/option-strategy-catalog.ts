export type StrategyCategory =
  | 'directional'
  | 'income'
  | 'volatility'
  | 'vertical'
  | 'time'
  | 'synthetic'
  | 'advanced';

export type StrategyBias = 'bullish' | 'bearish' | 'neutral' | 'volatility';
export type StrategyRisk = 'limited' | 'defined' | 'substantial' | 'unlimited';

export interface OptionStrategyTemplate {
  id: string;
  name: string;
  englishName: string;
  category: StrategyCategory;
  bias: StrategyBias;
  risk: StrategyRisk;
  structure: string;
  outlook: string;
  maxProfit: string;
  maxLoss: string;
  breakeven: string;
  caution: string;
}

export const strategyCategoryNames: Record<StrategyCategory, string> = {
  directional: 'جهت‌دار',
  income: 'درآمد و پوشش',
  volatility: 'نوسان',
  vertical: 'اسپرد عمودی',
  time: 'زمانی و مورب',
  synthetic: 'سنتتیک و هم‌ارزی',
  advanced: 'پیشرفته و نسبتی',
};

export const strategyBiasNames: Record<StrategyBias, string> = {
  bullish: 'صعودی',
  bearish: 'نزولی',
  neutral: 'خنثی',
  volatility: 'حرکت شدید قیمت',
};

export const strategyRiskNames: Record<StrategyRisk, string> = {
  limited: 'زیان محدود به مبلغ پرداختی',
  defined: 'ریسک محدود با اجرای کامل ترکیب',
  substantial: 'ریسک قابل‌توجه؛ نیازمند وثیقه و مدیریت فعال',
  unlimited: 'ریسک بالقوه نامحدود',
};

// Strategy definitions are educational templates, not trading instructions.
// Premium, strike, fees, margin, liquidity, exercise and settlement depend on the actual TSE contract.
export const optionStrategyCatalog: OptionStrategyTemplate[] = [
  {
    id: 'long-call', name: 'خرید کال', englishName: 'Long Call', category: 'directional', bias: 'bullish', risk: 'limited',
    structure: 'خرید یک Call', outlook: 'انتظار رشد محسوس دارایی پایه تا پیش از سررسید.',
    maxProfit: 'از نظر نظری نامحدود', maxLoss: 'حق‌بیمه و کارمزد پرداختی', breakeven: 'قیمت اعمال + حق‌بیمه + هزینه‌ها',
    caution: 'افت ارزش زمانی و کاهش نوسان ضمنی می‌تواند پیش از سررسید زیان ایجاد کند.',
  },
  {
    id: 'long-put', name: 'خرید پوت', englishName: 'Long Put', category: 'directional', bias: 'bearish', risk: 'limited',
    structure: 'خرید یک Put', outlook: 'انتظار افت دارایی پایه یا پوشش ریسک نزولی.',
    maxProfit: 'محدود؛ با نزدیک‌شدن دارایی پایه به صفر', maxLoss: 'حق‌بیمه و کارمزد پرداختی', breakeven: 'قیمت اعمال − حق‌بیمه + هزینه‌ها',
    caution: 'افت ارزش زمانی و باقی‌ماندن قیمت بالاتر از نقطهٔ سربه‌سر، زیان می‌سازد.',
  },
  {
    id: 'short-call', name: 'فروش کال بدون پوشش', englishName: 'Naked Short Call', category: 'income', bias: 'neutral', risk: 'unlimited',
    structure: 'فروش یک Call بدون مالکیت دارایی پایه یا پوشش Call دیگر', outlook: 'ثبات یا افت ملایم دارایی پایه و کاهش ارزش زمانی.',
    maxProfit: 'حق‌بیمهٔ دریافتی منهای هزینه‌ها', maxLoss: 'بالقوه نامحدود', breakeven: 'قیمت اعمال + حق‌بیمهٔ دریافتی − هزینه‌ها',
    caution: 'ریسک نامحدود و نیاز به وجه تضمین؛ در نسخهٔ فعلی فقط برای تحلیل، نه اجرای سفارش.',
  },
  {
    id: 'short-put', name: 'فروش پوت با وثیقه', englishName: 'Cash-Secured Short Put', category: 'income', bias: 'bullish', risk: 'substantial',
    structure: 'فروش یک Put و نگهداری وجه نقد/وثیقهٔ کافی', outlook: 'ثبات یا رشد دارایی پایه؛ آمادگی برای خرید آن در قیمت اعمال.',
    maxProfit: 'حق‌بیمهٔ دریافتی منهای هزینه‌ها', maxLoss: 'تا قیمت اعمال × اندازهٔ قرارداد، پس از کسر حق‌بیمه', breakeven: 'قیمت اعمال − حق‌بیمهٔ دریافتی + هزینه‌ها',
    caution: 'وجه تضمین و تعهد خرید باید با مقررات و مشخصات همان قرارداد محاسبه شود.',
  },
  {
    id: 'covered-call', name: 'کال پوشش‌داده‌شده', englishName: 'Covered Call', category: 'income', bias: 'neutral', risk: 'substantial',
    structure: 'مالکیت دارایی پایه + فروش Call متناظر', outlook: 'بازار خنثی تا صعود ملایم؛ دریافت حق‌بیمه در برابر واگذاری بخشی از رشد.',
    maxProfit: 'محدود به قیمت اعمال و حق‌بیمه؛ با احتساب بهای خرید سهم محاسبه شود', maxLoss: 'افت دارایی پایه، با کسر حق‌بیمه', breakeven: 'بهای تمام‌شدهٔ سهم − حق‌بیمهٔ خالص',
    caution: 'پوشش باید تعداد سهم لازم برای اندازهٔ قرارداد را داشته باشد؛ سقف سود و ریسک افت سهم را ببینید.',
  },
  {
    id: 'protective-put', name: 'پوت حفاظتی', englishName: 'Protective Put', category: 'income', bias: 'bullish', risk: 'defined',
    structure: 'مالکیت دارایی پایه + خرید Put', outlook: 'نگهداری دارایی با کف‌گذاری برای زیان نزولی.',
    maxProfit: 'با رشد سهم ادامه می‌یابد، منهای هزینهٔ بیمه', maxLoss: 'تقریباً تا قیمت اعمال، به‌اضافهٔ حق‌بیمه و هزینه‌ها', breakeven: 'بهای سهم + حق‌بیمهٔ پوت + هزینه‌ها',
    caution: 'سررسید و اندازهٔ پوشش باید با دارایی پایه هماهنگ باشد.',
  },
  {
    id: 'collar', name: 'کالر', englishName: 'Collar', category: 'income', bias: 'neutral', risk: 'defined',
    structure: 'مالکیت سهم + خرید Put پایین‌تر + فروش Call بالاتر', outlook: 'محدودکردن هم‌زمان زیان نزولی و سود صعودی.',
    maxProfit: 'محدود به Call فروخته‌شده و خالص حق‌بیمه‌ها', maxLoss: 'محدودشده به Put خریداری‌شده و بهای سهم', breakeven: 'بهای سهم − حق‌بیمهٔ خالص ترکیب',
    caution: 'سررسیدها و تعداد سهم‌ها را یکسان‌سازی و هزینهٔ اعمال را لحاظ کنید.',
  },
  {
    id: 'cash-secured-put', name: 'پوت وثیقه‌شدهٔ نقدی', englishName: 'Cash-Secured Put', category: 'income', bias: 'bullish', risk: 'substantial',
    structure: 'فروش Put با وجه نقد کافی برای تعهد احتمالی خرید', outlook: 'ورود به دارایی در قیمت پایین‌تر یا کسب حق‌بیمه در بازار باثبات.',
    maxProfit: 'حق‌بیمهٔ خالص', maxLoss: 'قیمت اعمال × اندازهٔ قرارداد، منهای حق‌بیمه', breakeven: 'قیمت اعمال − حق‌بیمهٔ خالص',
    caution: 'با Short Put هم‌ارز است؛ وثیقهٔ واقعی را از مقررات کارگزار/بورس بررسی کنید.',
  },
  {
    id: 'bull-call-spread', name: 'اسپرد صعودی کال', englishName: 'Bull Call Debit Spread', category: 'vertical', bias: 'bullish', risk: 'defined',
    structure: 'خرید Call با اعمال پایین + فروش Call با اعمال بالاتر؛ سررسید یکسان', outlook: 'رشد محدود تا بالای اعمال دوم.',
    maxProfit: 'فاصلهٔ اعمال‌ها − خالص حق‌بیمهٔ پرداختی', maxLoss: 'خالص حق‌بیمهٔ پرداختی', breakeven: 'اعمال Call خریداری‌شده + خالص بدهی',
    caution: 'هر دو پایه باید قابل معامله باشند؛ اختلاف نقدشوندگی می‌تواند اجرای اسپرد را مختل کند.',
  },
  {
    id: 'bear-call-spread', name: 'اسپرد نزولی کال', englishName: 'Bear Call Credit Spread', category: 'vertical', bias: 'bearish', risk: 'defined',
    structure: 'فروش Call با اعمال پایین + خرید Call با اعمال بالاتر؛ سررسید یکسان', outlook: 'ثبات یا افت قیمت و ماندن زیر اعمال اول.',
    maxProfit: 'خالص اعتبار دریافتی', maxLoss: 'فاصلهٔ اعمال‌ها − اعتبار خالص', breakeven: 'اعمال Call فروخته‌شده + اعتبار خالص',
    caution: 'به وجه تضمین پایهٔ Short و امکان اجرای هم‌زمان هر دو سفارش توجه شود.',
  },
  {
    id: 'bull-put-spread', name: 'اسپرد صعودی پوت', englishName: 'Bull Put Credit Spread', category: 'vertical', bias: 'bullish', risk: 'defined',
    structure: 'فروش Put با اعمال بالاتر + خرید Put با اعمال پایین‌تر؛ سررسید یکسان', outlook: 'ثبات یا رشد قیمت بالاتر از اعمال بالاتر.',
    maxProfit: 'خالص اعتبار دریافتی', maxLoss: 'فاصلهٔ اعمال‌ها − اعتبار خالص', breakeven: 'اعمال Put فروخته‌شده − اعتبار خالص',
    caution: 'ریسک اعمال زودتر/تسویه و وجه تضمین باید جداگانه بررسی شود.',
  },
  {
    id: 'bear-put-spread', name: 'اسپرد نزولی پوت', englishName: 'Bear Put Debit Spread', category: 'vertical', bias: 'bearish', risk: 'defined',
    structure: 'خرید Put با اعمال بالاتر + فروش Put با اعمال پایین‌تر؛ سررسید یکسان', outlook: 'افت قیمت تا محدودهٔ اعمال دوم.',
    maxProfit: 'فاصلهٔ اعمال‌ها − خالص بدهی', maxLoss: 'خالص حق‌بیمهٔ پرداختی', breakeven: 'اعمال Put خریداری‌شده − خالص بدهی',
    caution: 'سود در افت‌های بسیار شدید هم به فاصلهٔ دو اعمال محدود می‌ماند.',
  },
  {
    id: 'long-straddle', name: 'استرادل خرید', englishName: 'Long Straddle', category: 'volatility', bias: 'volatility', risk: 'limited',
    structure: 'خرید Call و Put با اعمال و سررسید یکسان', outlook: 'انتظار حرکت بزرگ قیمت در هر جهت یا افزایش نوسان.',
    maxProfit: 'در رشد صعودی بالقوه نامحدود؛ در افت تا صفر محدود', maxLoss: 'مجموع دو حق‌بیمه و هزینه‌ها', breakeven: 'اعمال ± مجموع حق‌بیمه‌ها',
    caution: 'حرکت قیمت باید از حق‌بیمهٔ گران و افت ارزش زمانی بیشتر باشد.',
  },
  {
    id: 'short-straddle', name: 'استرادل فروش', englishName: 'Short Straddle', category: 'volatility', bias: 'neutral', risk: 'unlimited',
    structure: 'فروش Call و Put با اعمال و سررسید یکسان', outlook: 'انتظار ماندن قیمت نزدیک اعمال و کاهش نوسان.',
    maxProfit: 'مجموع حق‌بیمه‌های دریافتی', maxLoss: 'بالقوه نامحدود در رشد قیمت؛ بسیار زیاد در افت', breakeven: 'اعمال ± مجموع حق‌بیمه‌ها',
    caution: 'فروش دوطرفه، نوسان و وجه تضمین سنگین دارد؛ برای اجرای خودکار مناسب نیست.',
  },
  {
    id: 'long-strangle', name: 'استرنگل خرید', englishName: 'Long Strangle', category: 'volatility', bias: 'volatility', risk: 'limited',
    structure: 'خرید Put با اعمال پایین + خرید Call با اعمال بالاتر', outlook: 'حرکت بزرگ قیمت؛ معمولاً هزینه کمتر از استرادل.',
    maxProfit: 'در رشد صعودی بالقوه نامحدود؛ در افت تا صفر محدود', maxLoss: 'مجموع دو حق‌بیمه', breakeven: 'اعمال Put − هزینه یا اعمال Call + هزینه',
    caution: 'اعمال دورتر ارزان‌ترند اما حرکت بزرگ‌تری برای سربه‌سر لازم دارند.',
  },
  {
    id: 'short-strangle', name: 'استرنگل فروش', englishName: 'Short Strangle', category: 'volatility', bias: 'neutral', risk: 'unlimited',
    structure: 'فروش Put پایین‌تر + فروش Call بالاتر', outlook: 'قیمت در بازهٔ اعمال‌ها بماند و نوسان کاهش یابد.',
    maxProfit: 'مجموع حق‌بیمه‌های دریافتی', maxLoss: 'بالقوه نامحدود در صعود؛ زیاد در سقوط', breakeven: 'اعمال Put − اعتبار یا اعمال Call + اعتبار',
    caution: 'ریسک گپ و زیان نامتقارن؛ وثیقهٔ هر دو پایه لازم است.',
  },
  {
    id: 'strap', name: 'استرپ', englishName: 'Strap', category: 'volatility', bias: 'volatility', risk: 'limited',
    structure: 'خرید دو Call و یک Put هم‌اعمال و هم‌سررسید', outlook: 'حرکت بزرگ، با تمایل صعودی بیشتر.',
    maxProfit: 'صعود بالقوه نامحدود؛ نزول تا صفر محدود', maxLoss: 'مجموع حق‌بیمهٔ سه قرارداد', breakeven: 'دو نقطه؛ تابع قیمت‌های هر سه پایه',
    caution: 'وزن دو Call، ریسک جهت‌دار صعودی ایجاد می‌کند.',
  },
  {
    id: 'strip', name: 'استریپ', englishName: 'Strip', category: 'volatility', bias: 'volatility', risk: 'limited',
    structure: 'خرید یک Call و دو Put هم‌اعمال و هم‌سررسید', outlook: 'حرکت بزرگ، با تمایل نزولی بیشتر.',
    maxProfit: 'افت تا صفر محدود؛ صعود بالقوه نامحدود', maxLoss: 'مجموع حق‌بیمهٔ سه قرارداد', breakeven: 'دو نقطه؛ تابع قیمت‌های هر سه پایه',
    caution: 'وزن دو Put، ریسک جهت‌دار نزولی ایجاد می‌کند.',
  },
  {
    id: 'call-butterfly', name: 'باترفلای کال', englishName: 'Call Butterfly', category: 'vertical', bias: 'neutral', risk: 'defined',
    structure: 'خرید Call پایین + فروش دو Call میانی + خرید Call بالا؛ نسبت ۱:۲:۱', outlook: 'قیمت نزدیک اعمال میانی در سررسید.',
    maxProfit: 'فاصلهٔ اعمال‌ها − خالص بدهی', maxLoss: 'خالص بدهی', breakeven: 'دو نقطه پیرامون اعمال میانی',
    caution: 'بستهٔ چندپایه به اجرای دقیق و نقدشوندگی همهٔ اعمال‌ها وابسته است.',
  },
  {
    id: 'put-butterfly', name: 'باترفلای پوت', englishName: 'Put Butterfly', category: 'vertical', bias: 'neutral', risk: 'defined',
    structure: 'خرید Put پایین + فروش دو Put میانی + خرید Put بالا؛ نسبت ۱:۲:۱', outlook: 'قیمت نزدیک اعمال میانی در سررسید.',
    maxProfit: 'فاصلهٔ اعمال‌ها − خالص بدهی', maxLoss: 'خالص بدهی', breakeven: 'دو نقطه پیرامون اعمال میانی',
    caution: 'اندازهٔ قرارداد و نقدشوندگی هر سه اعمال را بررسی کنید.',
  },
  {
    id: 'iron-butterfly', name: 'آیرون باترفلای', englishName: 'Iron Butterfly', category: 'vertical', bias: 'neutral', risk: 'defined',
    structure: 'فروش Call و Put میانی + خرید Call بالاتر و Put پایین‌تر', outlook: 'قیمت نزدیک اعمال مرکزی بماند.',
    maxProfit: 'خالص اعتبار دریافتی', maxLoss: 'فاصلهٔ بال هر طرف − اعتبار خالص', breakeven: 'اعمال مرکزی ± اعتبار خالص',
    caution: 'شامل فروش دو اختیار است؛ وجه تضمین و بستن ترکیبی باید پشتیبانی شود.',
  },
  {
    id: 'call-condor', name: 'کندور کال', englishName: 'Call Condor', category: 'vertical', bias: 'neutral', risk: 'defined',
    structure: 'Callهای اعمال پلکانی؛ خرید پایین، فروش دو میانی، خرید بالا (۱:۱:۱:۱)', outlook: 'قیمت در محدودهٔ میانی بماند.',
    maxProfit: 'عرض ناحیهٔ سود − بدهی خالص', maxLoss: 'بدهی خالص', breakeven: 'دو نقطهٔ بیرونی محدودهٔ سود',
    caution: 'پیش از ساخت سفارش، نسبت‌ها و اعمال‌ها را روی زنجیرهٔ واقعی تأیید کنید.',
  },
  {
    id: 'put-condor', name: 'کندور پوت', englishName: 'Put Condor', category: 'vertical', bias: 'neutral', risk: 'defined',
    structure: 'Putهای اعمال پلکانی؛ ترکیب چهارپایه با ریسک محدود', outlook: 'قیمت در محدودهٔ میانی بماند.',
    maxProfit: 'عرض ناحیهٔ سود − بدهی خالص', maxLoss: 'بدهی خالص', breakeven: 'وابسته به حق‌بیمه و چهار اعمال',
    caution: 'سررسید یکسان و نسبت صحیح پایه‌ها ضروری است.',
  },
  {
    id: 'iron-condor', name: 'آیرون کندور', englishName: 'Iron Condor', category: 'vertical', bias: 'neutral', risk: 'defined',
    structure: 'فروش Put و Call دورتر از قیمت + خرید Put پایین‌تر و Call بالاتر', outlook: 'قیمت در بازهٔ دو اعمال فروخته‌شده باقی بماند.',
    maxProfit: 'اعتبار خالص', maxLoss: 'بزرگ‌ترِ عرض بال‌ها − اعتبار خالص', breakeven: 'اعمال‌های فروش ± اعتبار خالص',
    caution: 'دو فروش هم‌زمان، ریسک جهش و نیاز به وثیقه دارد؛ اجرای چندپایه اجباری است.',
  },
  {
    id: 'call-calendar', name: 'تقویمی کال', englishName: 'Call Calendar', category: 'time', bias: 'neutral', risk: 'defined',
    structure: 'فروش Call کوتاه‌مدت + خرید Call بلندمدت با اعمال یکسان', outlook: 'قیمت نزدیک اعمال تا سررسید کوتاه بماند؛ نوسان سررسید دورتر بالاتر باشد.',
    maxProfit: 'وابسته به زمان خروج و منحنی نوسان؛ معمولاً نزدیک اعمال', maxLoss: 'بدهی خالص اولیه، در صورت نگهداری با پوشش کامل', breakeven: 'ثابت نیست؛ تابع زمان و نوسان ضمنی',
    caution: 'دو سررسید رفتار یونانی متفاوت دارند؛ مدل سررسید یک‌تاریخی کافی نیست.',
  },
  {
    id: 'put-calendar', name: 'تقویمی پوت', englishName: 'Put Calendar', category: 'time', bias: 'neutral', risk: 'defined',
    structure: 'فروش Put کوتاه‌مدت + خرید Put بلندمدت با اعمال یکسان', outlook: 'قیمت نزدیک اعمال در سررسید کوتاه بماند.',
    maxProfit: 'وابسته به زمان، قیمت و نوسان', maxLoss: 'بدهی خالص اولیه در ساختار کاملاً پوشش‌داده‌شده', breakeven: 'پویا؛ با مدل قیمت‌گذاری مجدد محاسبه شود',
    caution: 'تاریخ‌ها و قیمت تسویهٔ هر قرارداد باید جداگانه وارد شوند.',
  },
  {
    id: 'call-diagonal', name: 'مورب کال', englishName: 'Call Diagonal', category: 'time', bias: 'bullish', risk: 'defined',
    structure: 'فروش Call کوتاه‌مدت + خرید Call بلندمدت با اعمال متفاوت', outlook: 'رشد ملایم و مدیریت تفاوت زمان/نوسان دو سررسید.',
    maxProfit: 'تابع زمان خروج و نوسان؛ سقف ثابت ساده ندارد', maxLoss: 'بدهی خالص با پوشش معتبر؛ فروش برهنه ریسک را تغییر می‌دهد', breakeven: 'پویا و وابسته به زمان',
    caution: 'بدون پوشش بلندمدت مناسب، ریسک فروش کوتاه‌مدت می‌تواند زیاد باشد.',
  },
  {
    id: 'put-diagonal', name: 'مورب پوت', englishName: 'Put Diagonal', category: 'time', bias: 'bearish', risk: 'defined',
    structure: 'فروش Put کوتاه‌مدت + خرید Put بلندمدت با اعمال متفاوت', outlook: 'افت محدود و مدیریت تفاوت زمان/نوسان دو سررسید.',
    maxProfit: 'تابع زمان خروج و نوسان', maxLoss: 'بدهی خالص با پوشش معتبر', breakeven: 'پویا و وابسته به زمان',
    caution: 'ریسک اعمال و وجه تضمین پایهٔ فروخته‌شده را جدا بررسی کنید.',
  },
  {
    id: 'call-ratio-spread', name: 'اسپرد نسبتی کال', englishName: 'Call Ratio Spread', category: 'advanced', bias: 'bullish', risk: 'unlimited',
    structure: 'خرید یک Call با اعمال پایین + فروش دو Call با اعمال بالاتر', outlook: 'صعود محدود تا ناحیهٔ اعمال‌های فروخته‌شده.',
    maxProfit: 'محدود در ناحیهٔ میانی', maxLoss: 'بالقوه نامحدود در رشد شدید، مگر با پوشش', breakeven: 'یک یا دو نقطه؛ تابع نسبت و حق‌بیمه',
    caution: 'نسبت فروش بیش از خرید، ممکن است Call برهنه باقی بگذارد.',
  },
  {
    id: 'put-ratio-spread', name: 'اسپرد نسبتی پوت', englishName: 'Put Ratio Spread', category: 'advanced', bias: 'bearish', risk: 'substantial',
    structure: 'خرید یک Put با اعمال بالا + فروش دو Put با اعمال پایین‌تر', outlook: 'افت محدود تا محدودهٔ اعمال‌های فروخته‌شده.',
    maxProfit: 'محدود در ناحیهٔ میانی', maxLoss: 'زیان بزرگ در سقوط شدید تا صفر', breakeven: 'وابسته به نسبت و حق‌بیمه',
    caution: 'تعداد فروش بیشتر، تعهد خرید دارایی در افت شدید را افزایش می‌دهد.',
  },
  {
    id: 'call-backspread', name: 'بک‌اسپرد کال', englishName: 'Call Backspread', category: 'advanced', bias: 'volatility', risk: 'defined',
    structure: 'فروش یک Call پایین + خرید دو Call بالاتر (نسبت معمول ۱:۲)', outlook: 'جهش شدید صعودی؛ گاهی با اعتبار خالص ساخته می‌شود.',
    maxProfit: 'بالقوه نامحدود در صعود شدید', maxLoss: 'محدود به ناحیهٔ اعمال‌ها و بدهی خالص', breakeven: 'دو نقطهٔ وابسته به خالص حق‌بیمه',
    caution: 'ناحیهٔ بین دو اعمال می‌تواند زیان‌ساز باشد؛ نسبت و وثیقه را محاسبه کنید.',
  },
  {
    id: 'put-backspread', name: 'بک‌اسپرد پوت', englishName: 'Put Backspread', category: 'advanced', bias: 'volatility', risk: 'defined',
    structure: 'فروش یک Put بالا + خرید دو Put پایین (نسبت معمول ۱:۲)', outlook: 'افت شدید قیمت.',
    maxProfit: 'با افت تا صفر محدود و وابسته به اعمال‌ها', maxLoss: 'محدود به ناحیهٔ بین اعمال‌ها و خالص حق‌بیمه', breakeven: 'دو نقطهٔ وابسته به خالص حق‌بیمه',
    caution: 'افت ملایم می‌تواند زیان بسازد؛ حرکت شدید لازم است.',
  },
  {
    id: 'bull-risk-reversal', name: 'ریسک‌ریورسال صعودی', englishName: 'Bull Risk Reversal', category: 'advanced', bias: 'bullish', risk: 'substantial',
    structure: 'خرید Call بالاتر + فروش Put پایین‌تر', outlook: 'صعود دارایی؛ ترکیب می‌تواند بدهی یا اعتبار خالص داشته باشد.',
    maxProfit: 'بالقوه نامحدود در صعود', maxLoss: 'زیاد در افت؛ با فروش Put تعهد ایجاد می‌شود', breakeven: 'وابسته به دو اعمال و خالص حق‌بیمه',
    caution: 'فروش Put وثیقه و آمادگی خرید دارایی را می‌طلبد.',
  },
  {
    id: 'bear-risk-reversal', name: 'ریسک‌ریورسال نزولی', englishName: 'Bear Risk Reversal', category: 'advanced', bias: 'bearish', risk: 'unlimited',
    structure: 'خرید Put پایین‌تر + فروش Call بالاتر', outlook: 'نزول دارایی؛ ساختار معکوس ریسک‌ریورسال صعودی.',
    maxProfit: 'در افت تا صفر محدود', maxLoss: 'بالقوه نامحدود در رشد به‌علت Call فروخته‌شده', breakeven: 'وابسته به اعمال‌ها و خالص حق‌بیمه',
    caution: 'Call فروخته‌شده بدون پوشش، ریسک نامحدود دارد.',
  },
  {
    id: 'synthetic-long', name: 'سهام سنتتیک صعودی', englishName: 'Synthetic Long Stock', category: 'synthetic', bias: 'bullish', risk: 'substantial',
    structure: 'خرید Call + فروش Put هم‌اعمال و هم‌سررسید', outlook: 'رفتار تقریبی مشابه موقعیت خرید دارایی پایه.',
    maxProfit: 'بالقوه نامحدود در صعود', maxLoss: 'تا صفر دارایی و تعهد فروش Put', breakeven: 'اعمال + خالص بدهی/اعتبار',
    caution: 'هم‌ارزی نظری پس از اعمال، کارمزد، وثیقه و تسویه تغییر می‌کند.',
  },
  {
    id: 'synthetic-short', name: 'سهام سنتتیک نزولی', englishName: 'Synthetic Short Stock', category: 'synthetic', bias: 'bearish', risk: 'unlimited',
    structure: 'فروش Call + خرید Put هم‌اعمال و هم‌سررسید', outlook: 'رفتار تقریبی مشابه فروش دارایی پایه.',
    maxProfit: 'با افت تا صفر محدود', maxLoss: 'بالقوه نامحدود در صعود', breakeven: 'اعمال ± خالص حق‌بیمه',
    caution: 'Call فروخته‌شده به وجه تضمین و کنترل ریسک صعودی نیاز دارد.',
  },
  {
    id: 'conversion', name: 'کانورژن', englishName: 'Conversion', category: 'synthetic', bias: 'neutral', risk: 'defined',
    structure: 'خرید سهم + خرید Put + فروش Call هم‌اعمال و هم‌سررسید', outlook: 'قفل‌کردن بازده تقریبی و بهره‌گیری از اختلاف قیمت/نرخ.',
    maxProfit: 'اختلاف قیمت‌گذاری پس از هزینه‌ها و تأمین مالی', maxLoss: 'ریسک‌های اجرا، تسویه و هزینهٔ تأمین مالی', breakeven: 'برابری قیمت‌ها پس از کارمزد و هزینهٔ سرمایه',
    caution: 'آربیتراژ بدون ریسک نیست؛ کارمزد، مالیات، وثیقه و ریسک اجرا لحاظ شود.',
  },
  {
    id: 'reversal', name: 'ریورسال', englishName: 'Reversal', category: 'synthetic', bias: 'neutral', risk: 'substantial',
    structure: 'فروش سهم + خرید Call + فروش Put هم‌اعمال و هم‌سررسید', outlook: 'طرف مقابل Conversion؛ بررسی اختلاف قیمت و هزینهٔ تأمین.',
    maxProfit: 'وابسته به شکاف قیمت‌گذاری پس از هزینه‌ها', maxLoss: 'ریسک فروش سهم، فروش Put و وثیقه', breakeven: 'برابری قیمت‌های آتی و فعلی با هزینه‌ها',
    caution: 'فروش سهم و اختیار ممکن است در بازار/کارگزاری محدودیت داشته باشد.',
  },
  {
    id: 'box-spread', name: 'باکس اسپرد', englishName: 'Box Spread', category: 'synthetic', bias: 'neutral', risk: 'defined',
    structure: 'ترکیب Bull Call و Bear Put با دو اعمال و یک سررسید', outlook: 'مقایسهٔ قیمت باکس با ارزش تسویهٔ ثابت.',
    maxProfit: 'اختلاف ارزش تسویه با قیمت باکس، پس از هزینه‌ها', maxLoss: 'اختلاف معکوس؛ در اجرای ناقص می‌تواند بزرگ شود', breakeven: 'ارزش تنزیل‌شدهٔ اختلاف اعمال',
    caution: 'در بازار کم‌عمق، ریسک پایه‌های پرنشده و تسویه از سود نظری بیشتر است.',
  },
  {
    id: 'jade-lizard', name: 'جید لیزارد', englishName: 'Jade Lizard', category: 'advanced', bias: 'bullish', risk: 'substantial',
    structure: 'فروش Put + فروش Call اسپرد (فروش Call و خرید Call بالاتر)', outlook: 'ثبات تا صعود ملایم و دریافت اعتبار؛ سقف ریسک صعودی پوشش داده می‌شود.',
    maxProfit: 'اعتبار خالص تا محدودهٔ نزولی', maxLoss: 'افت دارایی تا صفر منهای اعتبار دریافتی', breakeven: 'اعمال Put − اعتبار؛ اعتبار باید عرض Call Spread را بپوشاند',
    caution: 'فروش Put همچنان زیان نزولی بزرگ و وثیقه دارد.',
  },
  {
    id: 'seagull', name: 'سیگال صعودی', englishName: 'Bullish Seagull', category: 'advanced', bias: 'bullish', risk: 'substantial',
    structure: 'خرید Call + فروش Put پایین‌تر + فروش Call دورتر (نسخه‌های مختلف دارد)', outlook: 'صعود ملایم با کاهش هزینهٔ اولیه.',
    maxProfit: 'محدود به Call فروخته‌شده در نسخهٔ رایج', maxLoss: 'افت شدید به‌دلیل Put فروخته‌شده', breakeven: 'تابع اعمال و نسبت دقیق پایه‌ها',
    caution: 'نام Seagull نسخه‌های متفاوت دارد؛ قبل از محاسبه ساختار دقیق را تثبیت کنید.',
  },
  {
    id: 'broken-wing-butterfly', name: 'باترفلای بال‌شکسته', englishName: 'Broken-Wing Butterfly', category: 'advanced', bias: 'neutral', risk: 'substantial',
    structure: 'باترفلای Call یا Put با فاصلهٔ نامتقارن بین اعمال‌ها', outlook: 'تمرکز سود نزدیک یک اعمال با کاهش هزینهٔ خالص.',
    maxProfit: 'نامتقارن و وابسته به سمت بال کوتاه/بلند', maxLoss: 'در سمت بالِ بازتر ممکن است بزرگ باشد', breakeven: 'با حق‌بیمه و فاصلهٔ نامتقارن محاسبه شود',
    caution: 'ممکن است در یک سمت ریسک تعریف‌نشده یا نیاز به وثیقه ایجاد شود.',
  },
  {
    id: 'call-ladder', name: 'نردبان کال نزولی', englishName: 'Call Ladder', category: 'advanced', bias: 'bearish', risk: 'unlimited',
    structure: 'خرید Call پایین + فروش Callهای بالاتر در اعمال‌های متفاوت', outlook: 'ثبات یا افت؛ ساختارهای نسبت‌دار، اعتبار اولیه می‌سازند.',
    maxProfit: 'محدود و تابع ساختار', maxLoss: 'بالقوه نامحدود در صعود', breakeven: 'چند نقطه؛ تابع اعمال و نسبت',
    caution: 'فروش Call اضافه می‌تواند ریسک نامحدود ایجاد کند.',
  },
  {
    id: 'put-ladder', name: 'نردبان پوت', englishName: 'Put Ladder', category: 'advanced', bias: 'bearish', risk: 'substantial',
    structure: 'ترکیب خرید و فروش چند Put در اعمال پلکانی', outlook: 'نزول کنترل‌شده با ساختار نسبت‌دار.',
    maxProfit: 'وابسته به نسبت و اعمال‌ها', maxLoss: 'در افت شدید ممکن است بزرگ باشد', breakeven: 'چند نقطه؛ تابع نسبت و حق‌بیمه',
    caution: 'ریسک پایین‌دست و تعهد Putهای فروخته‌شده را مشخص کنید.',
  },
  {
    id: 'double-calendar', name: 'تقویمی دوطرفه', englishName: 'Double Calendar', category: 'time', bias: 'neutral', risk: 'defined',
    structure: 'تقویمی Call و Put در دو سوی قیمت پایه', outlook: 'قیمت تا سررسید نزدیک در محدوده بماند و نوسان دورتر بالا برود.',
    maxProfit: 'پویا؛ تابع قیمت و IV دو سررسید', maxLoss: 'معمولاً بدهی خالص در ترکیب پوشش‌داده‌شده', breakeven: 'دو مرز پویا',
    caution: 'چهار پایه و دو سررسید؛ قیمت‌گذاری و بستن مرحله‌ای لازم است.',
  },
  {
    id: 'long-guts', name: 'گاتس خرید', englishName: 'Long Guts', category: 'volatility', bias: 'volatility', risk: 'limited',
    structure: 'خرید Call داخل پول + خرید Put داخل پول', outlook: 'حرکت بزرگ قیمت در هر جهت.',
    maxProfit: 'صعود بالقوه نامحدود؛ نزول تا صفر محدود', maxLoss: 'مجموع حق‌بیمه‌ها', breakeven: 'دو نقطهٔ بیرون از اعمال‌ها',
    caution: 'گران‌تر از Strangle معمولی است؛ مجموع هزینه را مقایسه کنید.',
  },
  {
    id: 'short-guts', name: 'گاتس فروش', englishName: 'Short Guts', category: 'volatility', bias: 'neutral', risk: 'unlimited',
    structure: 'فروش Call داخل پول + فروش Put داخل پول', outlook: 'ثبات نزدیک قیمت‌های اعمال و افت نوسان.',
    maxProfit: 'مجموع حق‌بیمه‌های دریافتی', maxLoss: 'بالقوه نامحدود در صعود؛ زیاد در افت', breakeven: 'دو نقطه بر پایهٔ مجموع حق‌بیمه',
    caution: 'فروش دو اختیار داخل پول، تعهد و وجه تضمین بالایی دارد.',
  },
  {
    id: 'covered-strangle', name: 'استرنگل پوشش‌داده‌شده', englishName: 'Covered Strangle', category: 'income', bias: 'bullish', risk: 'substantial',
    structure: 'مالکیت سهم + فروش Call + فروش Put', outlook: 'ثبات تا صعود؛ دریافت دو حق‌بیمه و احتمال افزایش تعداد سهم.',
    maxProfit: 'محدود از سمت Call', maxLoss: 'افت سهم به‌علاوهٔ تعهد Put', breakeven: 'به بهای سهم و اعتبارهای خالص وابسته است',
    caution: 'فروش Put با پوشش سهم، تعهد اضافی برای خرید ایجاد می‌کند.',
  },
  {
    id: 'poor-mans-covered-call', name: 'کال پوشش‌داده‌شدهٔ جایگزین', englishName: 'Poor Man’s Covered Call', category: 'time', bias: 'bullish', risk: 'defined',
    structure: 'خرید Call بلندمدت داخل پول + فروش Call کوتاه‌مدت بیرون پول', outlook: 'صعود ملایم و کسب حق‌بیمهٔ دوره‌ای.',
    maxProfit: 'تابع سررسید بلندمدت و Call فروخته‌شده', maxLoss: 'بدهی خالص اولیه در ساختار پوشش‌دار', breakeven: 'پویا؛ با قیمت‌گذاری دو سررسید',
    caution: 'Call بلندمدت پوشش کاملِ هر تاریخ/اندازهٔ قرارداد را تضمین نمی‌کند.',
  },
  {
    id: 'short-call-spread', name: 'اسپرد اعتباری کال پوشش‌دار', englishName: 'Call Credit Spread', category: 'vertical', bias: 'bearish', risk: 'defined',
    structure: 'فروش Call نزدیک‌تر + خرید Call دورتر برای سقف‌گذاری ریسک', outlook: 'ثبات یا افت زیر اعمال فروش.',
    maxProfit: 'اعتبار خالص', maxLoss: 'فاصلهٔ اعمال‌ها − اعتبار خالص', breakeven: 'اعمال فروش + اعتبار خالص',
    caution: 'پوشش خریداری‌شده فقط در صورت تطبیق تعداد/سررسید، ریسک را محدود می‌کند.',
  },
  {
    id: 'long-call-spread', name: 'اسپرد بدهی کال', englishName: 'Call Debit Spread', category: 'vertical', bias: 'bullish', risk: 'defined',
    structure: 'خرید Call پایین‌تر + فروش Call بالاتر', outlook: 'صعود محدود با کاهش هزینهٔ خرید Call.',
    maxProfit: 'عرض اسپرد − بدهی خالص', maxLoss: 'بدهی خالص', breakeven: 'اعمال خرید + بدهی خالص',
    caution: 'کاهش سود از رشدهای بسیار زیاد، بهای محدودکردن ریسک است.',
  },
];

export function searchOptionStrategies(query: string, category?: StrategyCategory | 'all') {
  const q = query.trim().toLocaleLowerCase();
  return optionStrategyCatalog.filter(strategy => {
    const matchesCategory = !category || category === 'all' || strategy.category === category;
    const searchable = [
      strategy.name,
      strategy.englishName,
      strategy.structure,
      strategy.outlook,
      strategy.caution,
      strategyCategoryNames[strategy.category],
    ].join(' ').toLocaleLowerCase();
    return matchesCategory && (!q || searchable.includes(q));
  });
}
