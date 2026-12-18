-- تحديث الاسم التجاري في قاعدة البيانات الموجودة دون حذف أي بيانات أخرى
INSERT INTO settings (key, value) VALUES
  ('store_name', 'طيور ودواجن حمدي بسيوني'),
  ('welcome_message', 'أهلًا بكم في طيور ودواجن حمدي بسيوني'),
  ('tagline', 'الطيور والدواجن واللحوم والمواد الغذائية'),
  ('description', 'نوفر لكم الطيور والدواجن واللحوم والمواد الغذائية بجودة مميزة')
ON CONFLICT(key) DO UPDATE SET value = excluded.value;
