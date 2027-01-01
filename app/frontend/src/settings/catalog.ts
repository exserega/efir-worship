import { language, uiText } from '../i18n.ts'
import { Globe, Languages, Monitor, Settings2, Video, Volume2 } from 'lucide-react'

export const pages = [
  { id: 'general', name: uiText("Общее"), icon: Settings2 },
  { id: 'screens', name: uiText("Экраны"), icon: Monitor },
  { id: 'audio', name: uiText("Аудио"), icon: Volume2 },
  { id: 'video', name: uiText("Видеоввод"), icon: Video },
  { id: 'network', name: uiText("Сеть"), icon: Globe },
  { id: 'translation', name: uiText("Перевод"), icon: Languages },
] as const

export type PageId = typeof pages[number]['id']
type Entry = { page: PageId; label: string; hint?: string; terms?: string }

export const settings = {
  'ui.language': { page: 'general', label: language === 'en' ? 'Language' : 'Язык приложения',
    terms: 'interface language english russian интерфейс язык английский русский' },
  'panel.library': { page: 'general', label: uiText("Показывать библиотеку"), hint: uiText("Папки презентаций будут видны над плейлистами на этом пульте. Когда библиотека скрыта, откройте её через нижний плюс и «Из библиотеки»."), terms: uiText("панель материалы библиотека скрыть плейлисты папки") },
  'logo.file': { page: 'general', label: uiText("Изображение"), hint: uiText("«Снять до логотипа» показывает изображение по центру на чёрном фоне. Лучше выбрать картинку 1920×1080 или PNG с прозрачным фоном."), terms: uiText("логотип logo картинка") },
  'logo.targets': { page: 'general', label: uiText("Где показывать"), hint: uiText("Кнопка «Логотип» и клавиша L снимают слайд, фон, ролик, стих, сообщение и оверлеи и показывают логотип на выбранных экранах. Музыка и таймер сцены продолжают работать."), terms: uiText("логотип снять до логотипа очистить clear зал сцена") },
  'startup.service': { page: 'general', label: uiText("Режим служения"), hint: uiText("После запуска пульт защищает план и экраны от случайного удаления и переключения. Снять защиту можно в меню «Панели»."), terms: uiText("запуск защита") },
  'startup.audience': { page: 'general', label: uiText("Включать зал"), hint: uiText("Выход зала включается после подключения к серверу. Нужен назначенный монитор. На экран выйдет текущая программа — прошлый слайд или логотип."), terms: uiText("запуск сразу экран") },
  'startup.stage': { page: 'general', label: uiText("Включать сцену"), hint: uiText("Выход сцены включается после подключения к серверу. Нужен назначенный монитор. На экран выйдет текущая программа — прошлый слайд или логотип."), terms: uiText("запуск сразу монитор") },
  'keys.next': { page: 'general', label: uiText("Дальше"), hint: uiText("Нажмите «Назначить», затем клавишу. Если F9 работает только с Fn, нажмите её без Fn: «Эфир» запомнит то, что она посылает. Пока экраны включены, клавиша только листает слайды."), terms: uiText("клавиши показа f9 fn следующий слайд горячие кнопки педаль переключать") },
  'keys.previous': { page: 'general', label: uiText("Назад"), hint: uiText("Возвращает предыдущий слайд. Если выбрать клавишу команды «Дальше», они поменяются местами."), terms: uiText("клавиши показа f8 fn предыдущий слайд горячие кнопки педаль переключать") },
  'data.database': { page: 'general', label: uiText("База"), hint: uiText("Песни, планы, настройки и история. «Сделать копию» сохраняет базу рядом в папку .backups без медиафайлов. Делайте копию до служения."), terms: uiText("данные sqlite резервная копия backup") },
  'data.desk': { page: 'general', label: uiText("Настройки пульта"), hint: uiText("Панели, клавиши, звуковые выходы и темы этого окна сохраняются вместе с базой. Новое окно получает их само. «Вернуть» заменит настройки этого окна сохранёнными."), terms: uiText("восстановить профиль панели раскладка перенос") },
  'data.media': { page: 'general', label: uiText("Медиа"), hint: uiText("Рабочие копии фонов, роликов и музыки. Переносите эту папку вместе с базой."), terms: uiText("данные файлы видео") },
  'screens.setup': { page: 'screens', label: uiText("Мониторы"), hint: uiText("Щёлкните монитор на схеме, чтобы назначить его выбранному выходу. «Определить экраны» выводит номер на каждом мониторе."), terms: uiText("led дисплей проектор схема") },
  'screens.outputs': { page: 'screens', label: uiText("Выходы"), hint: uiText("Зал, сцена и OBS. Название кнопки на пульте меняется щелчком по карандашу."), terms: uiText("зал сцена obs название на пульте включить") },
  'audio.music': { page: 'audio', label: uiText("Музыка"), hint: uiText("Звучит с пульта. Для Dante Via выберите выход Via, для DVS в режиме WDM — нужную пару."), terms: uiText("dante via dvs звук аудиовыходы") },
  'audio.video': { page: 'audio', label: uiText("Звук роликов"), hint: uiText("Звучит из окна зала, при выключенном зале — с пульта. Предпросмотр и зеркало остаются без звука."), terms: uiText("видео ролики аудиовыходы") },
  'audio.device': { page: 'audio', label: uiText("Устройство") },
  'audio.channels': { page: 'audio', label: uiText("Каналы"), hint: uiText("Моно на один канал удобно, когда пара заведена в микшер как два отдельных входа.") },
  'audio.volume': { page: 'audio', label: uiText("Громкость"), hint: uiText("Меняется сразу. Щелчок по проценту возвращает исходное значение.") },
  'speech.source': { page: 'audio', label: uiText("Вход"), hint: uiText("Отсюда «Стих по речи» и подсказки песен слышат пастора и вокал. Dante Via позволяет переводу слушать тот же сигнал."), terms: uiText("вход для речи аудиовход микрофон dante распознавание источник речи") },
  'speech.autostart': { page: 'audio', label: uiText("Слушать при запуске пульта"), hint: uiText("Общий звуковой вход для песен и Писания включается сам после запуска пульта."), terms: uiText("речь микрофон автозапуск") },
  'speech.level': { page: 'audio', label: uiText("Уровень"), hint: uiText("Проверка 10 секунд без записи и перевода. Хороший уровень речи — от −40 до −15 дБFS."), terms: uiText("сигнал проверить вход") },
  'speech.users': { page: 'audio', label: uiText("Кто слушает"), hint: uiText("Запуск и остановка на вкладках «Тексты» и «Писание». Устный перевод запускается отдельно.") },
  'video.sources': { page: 'video', label: uiText("Источники"), hint: uiText("Именованные камеры, телефоны, NDI и страницы. Слайд хранит ссылку на источник. Устройство можно заменить для всех связанных слайдов."), terms: uiText("камера телефон ndi qr веб захват") },
  'network.addresses': { page: 'network', label: uiText("Адреса"), hint: uiText("По ним телефоны открывают страницу камеры. Для доступа к камере браузеру телефона нужен доверенный HTTPS."), terms: uiText("ip wifi сеть https сертификат этот пк") },
  'network.propresenter': { page: 'network', label: uiText("Порт"), hint: uiText("Сеть → Порт в настройках ProPresenter. Пустое поле — порт по умолчанию. «Эфир» управляет только сообщением «Эфир — Писание»."), terms: 'propresenter api 50001 61818' },
  'network.message': { page: 'network', label: uiText("Сообщение «Эфир — Писание»"), hint: uiText("В ProPresenter создайте сообщение с этим именем и полем текста. Остальными сообщениями управляет оператор."), terms: uiText("propresenter писание стих") },
  'network.agape': { page: 'network', label: uiText("Каталог"), hint: uiText("Обновляет песни и сет-листы филиала. Местные планы и правки сохраняются."), terms: uiText("agape песни сет-листы firestore") },
  'translation.source': { page: 'translation', label: uiText("Язык спикера"), hint: uiText("«Авто» определяет язык по речи. Языки можно менять, пока перевод остановлен."), terms: uiText("спикер оригинал") },
  'translation.languages': { page: 'translation', label: uiText("Для слушателей"), hint: uiText("Языки, которые слушатели выбирают по QR. Меняются, пока перевод остановлен."), terms: uiText("устный agape qr перевод языки") },
  'translation.service': { page: 'translation', label: uiText("Сервис перевода"), terms: uiText("vertex ai google облако модель") },
  'translation.input': { page: 'translation', label: uiText("Звуковой вход"), hint: uiText("Перевод слушает Dante Via. Канал настраивается на странице «Аудио»."), terms: uiText("вход dante") },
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
