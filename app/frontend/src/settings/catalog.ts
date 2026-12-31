import { Globe, Languages, Monitor, Settings2, Video, Volume2 } from 'lucide-react'

export const pages = [
  { id: 'general', name: 'Общее', icon: Settings2 },
  { id: 'screens', name: 'Экраны', icon: Monitor },
  { id: 'audio', name: 'Аудио', icon: Volume2 },
  { id: 'video', name: 'Видеоввод', icon: Video },
  { id: 'network', name: 'Сеть', icon: Globe },
  { id: 'translation', name: 'Перевод', icon: Languages },
] as const

export type PageId = typeof pages[number]['id']
type Entry = { page: PageId; label: string; hint?: string; terms?: string }

export const settings = {
  'panel.library': { page: 'general', label: 'Показывать библиотеку', hint: 'Папки презентаций будут видны над плейлистами на этом пульте. Когда библиотека скрыта, откройте её через нижний плюс и «Из библиотеки».', terms: 'панель материалы библиотека скрыть плейлисты папки' },
  'logo.file': { page: 'general', label: 'Изображение', hint: '«Снять до логотипа» показывает изображение по центру на чёрном фоне. Лучше выбрать картинку 1920×1080 или PNG с прозрачным фоном.', terms: 'логотип logo картинка' },
  'logo.targets': { page: 'general', label: 'Где показывать', hint: 'Кнопка «Логотип» и клавиша L снимают слайд, фон, ролик, стих, сообщение и оверлеи и показывают логотип на выбранных экранах. Музыка и таймер сцены продолжают работать.', terms: 'логотип снять до логотипа очистить clear зал сцена' },
  'startup.service': { page: 'general', label: 'Режим служения', hint: 'После запуска пульт защищает план и экраны от случайного удаления и переключения. Снять защиту можно в меню «Панели».', terms: 'запуск защита' },
  'startup.audience': { page: 'general', label: 'Включать зал', hint: 'Выход зала включается после подключения к серверу. Нужен назначенный монитор. На экран выйдет текущая программа — прошлый слайд или логотип.', terms: 'запуск сразу экран' },
  'startup.stage': { page: 'general', label: 'Включать сцену', hint: 'Выход сцены включается после подключения к серверу. Нужен назначенный монитор. На экран выйдет текущая программа — прошлый слайд или логотип.', terms: 'запуск сразу монитор' },
  'keys.next': { page: 'general', label: 'Дальше', hint: 'Нажмите «Назначить», затем клавишу. Если F9 работает только с Fn, нажмите её без Fn: «Эфир» запомнит то, что она посылает. Пока экраны включены, клавиша только листает слайды.', terms: 'клавиши показа f9 fn следующий слайд горячие кнопки педаль переключать' },
  'keys.previous': { page: 'general', label: 'Назад', hint: 'Возвращает предыдущий слайд. Если выбрать клавишу команды «Дальше», они поменяются местами.', terms: 'клавиши показа f8 fn предыдущий слайд горячие кнопки педаль переключать' },
  'data.database': { page: 'general', label: 'База', hint: 'Песни, планы, настройки и история. «Сделать копию» сохраняет базу рядом в папку .backups без медиафайлов. Делайте копию до служения.', terms: 'данные sqlite резервная копия backup' },
  'data.desk': { page: 'general', label: 'Настройки пульта', hint: 'Панели, клавиши, звуковые выходы и темы этого окна сохраняются вместе с базой. Новое окно получает их само. «Вернуть» заменит настройки этого окна сохранёнными.', terms: 'восстановить профиль панели раскладка перенос' },
  'data.media': { page: 'general', label: 'Медиа', hint: 'Рабочие копии фонов, роликов и музыки. Переносите эту папку вместе с базой.', terms: 'данные файлы видео' },
  'screens.setup': { page: 'screens', label: 'Мониторы', hint: 'Щёлкните монитор на схеме, чтобы назначить его выбранному выходу. «Определить экраны» выводит номер на каждом мониторе.', terms: 'led дисплей проектор схема' },
  'screens.outputs': { page: 'screens', label: 'Выходы', hint: 'Зал, сцена и OBS. Название кнопки на пульте меняется щелчком по карандашу.', terms: 'зал сцена obs название на пульте включить' },
  'audio.music': { page: 'audio', label: 'Музыка', hint: 'Звучит с пульта. Для Dante Via выберите выход Via, для DVS в режиме WDM — нужную пару.', terms: 'dante via dvs звук аудиовыходы' },
  'audio.video': { page: 'audio', label: 'Звук роликов', hint: 'Звучит из окна зала, при выключенном зале — с пульта. Предпросмотр и зеркало остаются без звука.', terms: 'видео ролики аудиовыходы' },
  'audio.device': { page: 'audio', label: 'Устройство' },
  'audio.channels': { page: 'audio', label: 'Каналы', hint: 'Моно на один канал удобно, когда пара заведена в микшер как два отдельных входа.' },
  'audio.volume': { page: 'audio', label: 'Громкость', hint: 'Меняется сразу. Щелчок по проценту возвращает исходное значение.' },
  'speech.source': { page: 'audio', label: 'Вход', hint: 'Отсюда «Стих по речи» и подсказки песен слышат пастора и вокал. Dante Via позволяет переводу слушать тот же сигнал.', terms: 'вход для речи аудиовход микрофон dante распознавание источник речи' },
  'speech.autostart': { page: 'audio', label: 'Слушать при запуске пульта', hint: 'Общий звуковой вход для песен и Писания включается сам после запуска пульта.', terms: 'речь микрофон автозапуск' },
  'speech.level': { page: 'audio', label: 'Уровень', hint: 'Проверка 10 секунд без записи и перевода. Хороший уровень речи — от −40 до −15 дБFS.', terms: 'сигнал проверить вход' },
  'speech.users': { page: 'audio', label: 'Кто слушает', hint: 'Запуск и остановка на вкладках «Тексты» и «Писание». Устный перевод запускается отдельно.' },
  'video.sources': { page: 'video', label: 'Источники', hint: 'Именованные камеры, телефоны, NDI и страницы. Слайд хранит ссылку на источник. Устройство можно заменить для всех связанных слайдов.', terms: 'камера телефон ndi qr веб захват' },
  'network.addresses': { page: 'network', label: 'Адреса', hint: 'По ним телефоны открывают страницу камеры. Для доступа к камере браузеру телефона нужен доверенный HTTPS.', terms: 'ip wifi сеть https сертификат этот пк' },
  'network.propresenter': { page: 'network', label: 'Порт', hint: 'Сеть → Порт в настройках ProPresenter. Пустое поле — порт по умолчанию. «Эфир» управляет только сообщением «Эфир — Писание».', terms: 'propresenter api 50001 61818' },
  'network.message': { page: 'network', label: 'Сообщение «Эфир — Писание»', hint: 'В ProPresenter создайте сообщение с этим именем и полем текста. Остальными сообщениями управляет оператор.', terms: 'propresenter писание стих' },
  'network.agape': { page: 'network', label: 'Каталог', hint: 'Обновляет песни и сет-листы филиала. Местные планы и правки сохраняются.', terms: 'agape песни сет-листы firestore' },
  'translation.source': { page: 'translation', label: 'Язык спикера', hint: '«Авто» определяет язык по речи. Языки можно менять, пока перевод остановлен.', terms: 'спикер оригинал' },
  'translation.languages': { page: 'translation', label: 'Для слушателей', hint: 'Языки, которые слушатели выбирают по QR. Меняются, пока перевод остановлен.', terms: 'устный agape qr перевод языки' },
  'translation.service': { page: 'translation', label: 'Сервис перевода', terms: 'vertex ai google облако модель' },
  'translation.input': { page: 'translation', label: 'Звуковой вход', hint: 'Перевод слушает Dante Via. Канал настраивается на странице «Аудио».', terms: 'вход dante' },
} satisfies Record<string, Entry>

export type SettingId = keyof typeof settings

export function entry(id: SettingId): Entry {
  return settings[id]
}

export function findSettings(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return (Object.keys(settings) as SettingId[]).flatMap(id => {
    const item = entry(id)
    const page = pages.find(p => p.id === item.page)?.name
    const text = [page, item.label, item.hint, item.terms].join(' ').toLowerCase()
    return words.every(word => text.includes(word)) ? [{ id, ...item }] : []
  })
}
