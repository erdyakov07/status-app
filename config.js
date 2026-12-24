/*
 * Настройки подключения к Supabase.
 *
 * 1. Создайте бесплатный проект на https://supabase.com (карта не нужна).
 * 2. В Supabase откройте SQL Editor, вставьте содержимое schema.sql и нажмите Run.
 * 3. В Supabase откройте Project Settings -> API (или API Keys) и скопируйте сюда:
 *      - Project URL      -> SUPABASE_URL
 *      - публичный ключ   -> SUPABASE_ANON_KEY  (anon public / publishable)
 *
 * Пока оба значения пустые, приложение работает в демо-режиме:
 * список и статусы хранятся только в этом браузере и не синхронизируются.
 */
window.APP_CONFIG = {
  SUPABASE_URL: "https://bpuislwbluqydzzsmrhk.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_fG8lElIz2nAROcvfBoFHjg_HlD8biIh"
};
