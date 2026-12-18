-- حذف أقسام المجمدات نهائيًا من المتجر الحالي وأي تثبيت جديد.
-- لا توجد منتجات مرتبطة بهذه الأقسام عند تنفيذ التحديث الحالي.
DELETE FROM categories
WHERE name LIKE '%مجمد%' OR search_key LIKE '%مجمد%';

UPDATE settings SET value=REPLACE(value,' والمجمدات',''), updated_at=datetime('now')
WHERE key IN ('tagline','description','welcome_message');
