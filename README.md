# الجزيرة للصيانة | Aljazeera Maintenance

تطبيق Android لشركة الجزيرة للموارد البحرية، مبني باستخدام React وVite وCapacitor.

## ما تتضمنه النسخة الحالية
- تسجيل دخول Firebase بالبريد وكلمة المرور والتحقق من أن حساب الشركة نشط.
- تحميل المعدات وخطط الصيانة من مشروع Firestore الحالي.
- عرض المعدات وإضافتها وتعديل بياناتها.
- عرض خطط الصيانة الحالية وإنشاء خطط جديدة بفترات دورية.
- إنشاء مهام من بنود الخطة، وتحديد المتأخر منها، وفتح دورة الصيانة التالية بعد اكتمال جميع بنود الدورة.
- لا تعتمد المهمة مكتملة إلا بعد تسجيل نتيجة التنفيذ.
- مخزن مركزي: الأصناف، الاستلام، الصرف، الجرد، وسجل حركات المخزن.
- إدارة حسابات المستخدمين والأدوار من حساب المدير العام، بما فيها تفويض مدير آخر.
- حفظ محلي وذاكرة Firestore الدائمة، مع مزامنة تلقائية للكتابات المعلقة عند عودة الاتصال وزر تحديث/مزامنة.
- واجهة عربية مع عناوين أقسام باللغة الإنجليزية.

## التشغيل
```bash
npm install
npm run dev
```

## بناء Android
يتطلب Node.js 20 وJava 17 وAndroid SDK:
```bash
npm install
npm run build
npx cap add android
npx cap sync android
```

يمكن تشغيل GitHub Actions من تبويب Actions لبناء APK تجريبي قابل للتثبيت، ويُرفع الملف باسم `aljazeera-maintenance-debug-apk`.

## خطوة إعداد مطلوبة قبل الاستخدام
ملف `firestore.rules` يحتوي قواعد الصلاحيات حسب الأدوار. لم تُنشر القواعد تلقائياً إلى Firebase. افتح مشروع `aljazeera-maintenance` في Firebase Console ثم Firestore Database > Rules، وانسخ محتوى الملف وانشره. لا تستخدم التطبيق التشغيلي قبل نشر القواعد والتحقق من أن مستند المستخدم في `users/{uid}` يحمل `status: "active"` والدور الصحيح.

## اختبارات ما قبل التشغيل
- جرّب تسجيل الدخول بحساب المدير العام.
- تحقق من تحميل سجلات المعدات والخطط الموجودة في Firestore.
- أنشئ حساباً تجريبياً لكل دور وتحقق من حدود صلاحياته.
- اختبر إنشاء خطة، إكمال كل بنودها، وظهور دورة الاستحقاق التالية.
- اختبر الاستلام والصرف والجرد، ثم افصل الإنترنت وأعد الاتصال للتحقق من المزامنة.
- اختبر تثبيت APK وتشغيله على Redmi 12 فعلياً.

## حدود النسخة
- لا تحذف هذه النسخة سجلات المعدات القديمة المخفية؛ المجمدتان 1A و1B تظلان محفوظتين في Firestore وغير ظاهرتين في القائمة.
- إدارة الخطط تتضمن الإنشاء والعرض والجدولة الدورية؛ تحرير الخطة القديمة وحذفها يحتاجان استكمالاً لاحقاً.
- العناوين الأساسية ثنائية اللغة، لكن ترجمة كل الحقول والرسائل ليست مكتملة بعد.
- ملف APK الناتج من GitHub Actions هو Debug APK؛ إصدار الإنتاج الموقّع يحتاج مفتاح توقيع خاص بالشركة.


## Recent maintenance workflow updates
- Maintenance execution reports now close their task automatically after the technician records the completed checklist and notes.
- Preventive plan cycles are scheduled from the actual completion date.
- The legacy central approvals screen is removed from the app navigation; historical records are retained.
- Solar station shift logs are included in power-period summaries and daily work print reports.

- Build verification is required before distributing updated Android packages.
