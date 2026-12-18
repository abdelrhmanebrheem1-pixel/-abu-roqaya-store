-- إخفاء الأقسام القديمة من المتجر دون حذف المنتجات أو التأثير على الطلبات
-- الأقسام التي لا تحتوي على منتجات تُحذف، أما المرتبطة بمنتجات فتُعطّل لحماية العلاقات.
UPDATE categories
SET active = 0, updated_at = datetime('now')
WHERE EXISTS (SELECT 1 FROM products WHERE products.category_id = categories.id);

DELETE FROM categories
WHERE NOT EXISTS (SELECT 1 FROM products WHERE products.category_id = categories.id);
