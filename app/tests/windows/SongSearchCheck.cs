using Microsoft.Web.WebView2.Core;

internal static class SongSearchCheck
{
    internal static void Check(CoreWebView2 view, string folder, Func<string,string> eval,
                               Action<Func<bool>,string> until)
    {
        Directory.CreateDirectory(folder);
        string Call(string method, string args)
        {
            var task = view.CallDevToolsProtocolMethodAsync(method, args);
            until(() => task.IsCompleted, method);
            return task.GetAwaiter().GetResult();
        }
        void Size(int w, int h)
        {
            Call("Emulation.setDeviceMetricsOverride", $$"""{"width":{{w}},"height":{{h}},"deviceScaleFactor":1,"mobile":false}""");
            until(() => eval($"innerWidth === {w} && innerHeight === {h}") == "true", "Размер пульта");
        }
        void Shot(string name)
        {
            var start = Environment.TickCount64;
            until(() => Environment.TickCount64 >= start + 330, "Отрисовка");
            var data = Call("Page.captureScreenshot", """{"format":"png","captureBeyondViewport":false}""");
            using var doc = System.Text.Json.JsonDocument.Parse(data);
            File.WriteAllBytes(Path.Combine(folder, name + ".png"), doc.RootElement.GetProperty("data").GetBytesFromBase64());
            Console.WriteLine($"WebView2 {name}");
        }
        Size(1920,1080);
        if (Environment.GetEnvironmentVariable("EFIR_SONG_WAV") != null)
        {
            Call("Page.enable", "{}");
            var script = System.Text.Json.JsonSerializer.Serialize(new { source=VoiceSongCheck.InstallInput });
            var added = Call("Page.addScriptToEvaluateOnNewDocument", script);
            Call("Page.navigate", System.Text.Json.JsonSerializer.Serialize(new { url=new Uri(new Uri(view.Source), "/?capture=desktop").AbsoluteUri }));
            try {
                until(() => eval("!!window.testInput && window.voiceCount===1 && !document.querySelector('#output-songs')") == "true",
                      "Автозапуск без открытия панелей");
            } catch {
                Console.WriteLine(eval("[location.search,window.testInput,window.voiceCount,document.querySelector('.song-quick')?.title]"));
                Shot("auto-error");
                throw;
            }
            Call("Page.removeScriptToEvaluateOnNewDocument", added);
        }
        Shot("wide");
        if (Environment.GetEnvironmentVariable("EFIR_BASELINE") == "1")
        {
            Size(1366,768);
            Shot("small");
            return;
        }
        void Wait(string condition, string message) => until(() => eval(condition) == "true", message);
        void Type(string expression)
        {
            eval($$"""
                (() => {
                  const input = document.querySelector('#output-songs input');
                  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, {{expression}});
                  input.dispatchEvent(new Event('input',{bubbles:true}));
                })()
                """);
        }
        void Key(string key) => eval($"document.querySelector('#output-songs input').dispatchEvent(new KeyboardEvent('keydown',{{bubbles:true,key:'{key}'}}))");
        void Songs()
        {
            eval("document.querySelector('[aria-controls=output-songs]').click()");
            Wait("document.activeElement.matches('#output-songs input')", "Фокус ввода");
        }
        eval("window.sample = " + Environment.GetEnvironmentVariable("EFIR_SONG_SAMPLE"));
        eval("""
            window.readState = async () => {
                const {revision, program, outputs, stages, slide_audio, library} = await (await fetch('/api/state')).json()
                return {revision, library, frame: JSON.stringify([program,outputs,stages,slide_audio])}
            };
            readState().then(s => window.beforeSearch=s)
            """);
        Wait("!!window.beforeSearch", "Исходная программа");
        Songs();
        Shot("empty");
        if (Environment.GetEnvironmentVariable("EFIR_SONG_WAV") is { } wav)
        {
            try { VoiceSongCheck.Run(wav, eval, Wait, Shot, Size); }
            catch
            {
                Shot("voice-error");
                Console.WriteLine(eval("document.querySelector('#output-songs')?.innerText?.slice(0,130)"));
                throw;
            }
        }
        eval("""
            window.originalFetch = window.fetch;
            window.fetch = (url, options) => url === '/api/songs/search'
              ? Promise.resolve(new Response('{}',{status:503}))
              : originalFetch(url,options)
            """);
        Type("sample.query");
        Wait("document.querySelector('.song-info').innerText.includes('Поиск недоступен')", "Ошибка поиска");
        eval("""
            window.fetch = (url, options) => {
              if (url !== '/api/songs/search') return originalFetch(url, options);
              window.fetch=originalFetch;
              return new Promise(resolve => window.late=() => resolve(originalFetch(url, {...options,signal:undefined})))
            }
            """);
        Type("sample.query + ' ' + sample.query.split(' ').at(-1)");
        Wait("!!window.late", "Задержка ответа");
        Type("'цццъъъщщщ'");
        Wait("document.querySelector('.song-info').innerText.includes('Совпадений нет')", "Пустая выдача");
        eval("window.late()");
        Shot("no-hits");
        Wait("!document.querySelector('#song-match-0')", "Устаревшая выдача отброшена");
        if (eval("!!sample.repeats") == "true")
        {
            Type("sample.repeats");
            Wait("!!document.querySelector('#song-match-1')", "Повтор");
            Key("ArrowDown");
            Wait("document.querySelector('#song-match-1').dataset.active === 'true'", "Выбор стрелкой");
            Shot("repeat");
            Size(1366,768);
            Shot("small");
            Size(2560,1440);
            Shot("large");
            Size(3440,1440);
            Shot("ultra");
            Size(1920,1080);
        }
        Type("sample.query");
        Wait("!!document.querySelector('#song-match-0')", "Песня по словам");
        Shot("found");
        eval("readState().then(s => window.unchanged=s.revision === (window.searchRevision ?? beforeSearch.revision))");
        Wait("window.unchanged", "Поиск не меняет состояние");
        Key("Enter");
        Wait("document.getElementById('deck-slide-'+sample.slide)?.getAttribute('aria-pressed') === 'true'", "Подготовка");
        Wait("document.querySelector('.song-info').innerText.includes('Подготовлен')", "Подтверждение подготовки");
        eval("readState().then(s => window.safe=s.frame === beforeSearch.frame && s.library.presentation_id === sample.presentation)");
        Wait("window.safe", "Программа, выходы и сценический анонс сохранены");
        Shot("prepared");
        Size(760,700);
        eval("document.querySelector('#output-songs').scrollIntoView({block:'center'})");
        Shot("narrow");
        Size(390,844);
        eval("document.querySelector('#output-songs').scrollIntoView({block:'center'})");
        Shot("compact");
        Size(1920,1080);
        Type("'пробная строка проверки индекса'");
        Wait("document.querySelector('.song-info').innerText.includes('Совпадений нет')", "Отсутствующая песня");
        eval("""
            window.writeTest = async (command) => {
              const {epoch,revision} = await (await fetch('/api/state')).json();
              const response = await fetch('/api/commands', {method:'POST',headers:{'Content-Type':'application/json'},
                body:JSON.stringify({id:crypto.randomUUID(),epoch,revision,...command})})
              if (!response.ok) throw Error('Запись на стенде')
              return response.json()
            };
            window.material = {title:'Проверка',kind:'song',text:'Пpoбнaя cтpoкa пpoвepки индeкca'};
            writeTest({action:'library',operation:{kind:'create_presentation',title:'Проверка индекса'}})
              .then(() => writeTest({action:'add',section:'Куплет',material}))
              .then(state => window.testSlide = state.plan.at(-1).id)
            """);
        Wait("!!window.testSlide && !!document.querySelector('#song-match-0')", "Новая песня без перезапуска");
        Wait("document.querySelectorAll('#song-match-0 mark').length===4", "Кириллица и латинские двойники");
        eval("""
            writeTest({action:'edit',section:'Куплет',slide_id:testSlide,material:{...material,text:'Изменили песню на стенде'}})
              .then(() => window.edited=true)
            """);
        Wait("window.edited && document.querySelector('.song-info').innerText.includes('Совпадений нет')", "Старая версия исчезла");
        Type("'изменили песню на стенде'");
        Wait("!!document.querySelector('#song-match-0')", "Изменение текста");
        eval("document.querySelector('#song-match-0').click()");
        Wait("document.querySelector('.song-info').innerText.includes('Подготовлен')", "Выбор мышью");
        eval("readState().then(s => window.sameFrame=s.frame === beforeSearch.frame)");
        Wait("window.sameFrame", "Сохранность кадра после правки");
        Key("Escape");
        Wait("!document.querySelector('#output-songs')", "Закрытие панели");
        Size(1920,1080);
        Call("Page.enable", "{}");
        Call("Page.addScriptToEvaluateOnNewDocument", """{"source":"window.WebSocket = class extends WebSocket { constructor(url) { super(url); window.sockets = [...(window.sockets || []),this] } }"}""");
        if (Environment.GetEnvironmentVariable("EFIR_SONG_WAV") != null)
        {
            // Разрешение уже проверено на синтетическом входе. На повторном входе
            // подменяем устройства до загрузки React и останавливаемся на запросе доступа.
            var stub = """
                window.opens=0;
                Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async options=>{
                    window.selected=options.audio.deviceId?.exact;
                    window.opens++; throw new DOMException('Тестовый вход отключён','NotFoundError')
                }});
                const original=window.fetch;
                window.fetch=(url,options)=>url==='/api/voice/input'
                  ?Promise.resolve(new Response('{"capture":"browser"}')):original(url,options);
                """;
            Call("Page.addScriptToEvaluateOnNewDocument", System.Text.Json.JsonSerializer.Serialize(new { source=stub }));
            eval("localStorage.setItem('efir-voice-input','browser'); localStorage.setItem('efir-voice-device','test-device'); localStorage.setItem('efir-voice-autostart','on')");
            Call("Page.reload", "{}");
            Wait("window.opens===1 && window.selected==='test-device' && !!document.querySelector('.song-quick[data-mode=error]')", "Однократный автозапуск с разрешением");
            Wait("!!document.querySelector('.slide-tile:enabled')", "Ручной пульт после ошибки входа");
            Songs();
            eval("document.querySelector('.song-transport button[aria-expanded]').click()");
            Wait("!!document.querySelector('.song-options .voice-autostart input:checked')", "Автозапуск после ошибки");
            eval("document.querySelector('.song-options .voice-autostart input').click(); window.opens=-1; window.sockets=undefined");
        }
        Call("Page.reload", "{}");
        Wait("!!window.sockets && !!document.querySelector('#output-audio button:enabled')", "Повторный вход");
        if (Environment.GetEnvironmentVariable("EFIR_SONG_WAV") != null)
            Wait("window.opens===0 && !!document.querySelector('.song-quick[data-mode=idle]')", "Отключённый автозапуск");
        Songs();
        eval("""
            window.previousSocket=window.WebSocket
            window.WebSocket=class {
                constructor(){ setTimeout(()=>this.close(),100) }
                close(){
                    if(this.closed) return
                    this.closed=true
                    this.onclose?.(new CloseEvent('close'))
                }
            }
            sockets.forEach(s=>s.close())
            """);
        Wait("document.querySelector('.song-info').textContent.includes('Нет связи')", "Отключение");
        Shot("offline");
        Size(760,700);
        eval("document.querySelector('#output-songs').scrollIntoView({block:'center'})");
        Shot("offline-narrow");
        eval("window.WebSocket=window.previousSocket");
        Wait("!document.querySelector('.song-info').textContent.includes('Нет связи') && !!document.querySelector('.slide-tile:enabled')", "Восстановление связи");
        Console.WriteLine("Песни: поиск, подготовка, повторная индексация, потеря связи и сохранность кадра проверены.");
    }
}
