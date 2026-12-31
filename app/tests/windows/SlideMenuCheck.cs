// Временная презентация. Разрешено менять привязки, показ не запускаем.
internal static class SlideMenuCheck
{
    internal static void Check(Func<string, string> eval, Action<Func<bool>, string> until)
    {
        void Click(string selector)
        {
            var element = "document.querySelector('" + selector + "')";
            until(() => eval(element + "?.disabled") == "false", selector);
            eval(element + ".click()");
        }

        const string slide = "document.querySelector('#deck-slide-welcome')";
        until(() => eval(slide + "?.disabled") == "false", "Первый слайд");
        Click(".operator-bar [title=\"Темы слайдов и выходов\"]");
        until(() => eval("!!document.querySelector('.theme-gallery[open] .theme-grid button')") == "true",
            "Галерея тем");
        Click(".theme-gallery [aria-label=\"Закрыть\"]");
        Click(".operator-bar [title^=\"Общий поиск\"]");
        until(() => eval("!!document.querySelector('.quick-find .find-maximize')") == "true",
            "Настройка размера поиска");
        Click(".quick-find .find-maximize");
        Click(".quick-find [aria-label=\"Восстановить размер поиска\"]");
        eval("document.querySelector('.quick-find').dispatchEvent(new Event('cancel',{cancelable:true}))");
        until(() => eval("!document.querySelector('.quick-find')") == "true", "Закрытие поиска");
        Click(".dock-tabs [aria-label=\"Тексты\"]");
        until(() => eval("!!document.querySelector('#output-songs input')") == "true", "Тексты песен");
        Click(".dock-tabs [aria-label=\"Аудио\"]");
        Console.WriteLine("WebView2: темы, разворот поиска и вкладки «Тексты» и «Аудио» проверены.");
        eval(slide + ".dispatchEvent(new MouseEvent('contextmenu', { bubbles:true, cancelable:true, clientX:360, clientY:185 }))");
        Click(".slide-options [data-sub=action]");
        Click(".slide-submenu [aria-label=\"Таймер…\"]");
        until(() => eval("document.querySelector('.slide-settings select')?.options.length > 1") == "true",
            "Выбор таймера слайда");
        eval("""
            (() => {
                const timer = document.querySelector('.slide-settings select');
                timer.selectedIndex = 1;
                timer.dispatchEvent(new Event('change', {bubbles:true}));
            })()
            """);
        Click(".slide-settings footer .primary");
        until(() => eval(slide + ".querySelector('.slide-flags')?.textContent.includes('1')") == "true",
            "Индикатор действия на слайде");
        Click(".dock-tabs [aria-label=\"Таймеры\"]");
        until(() => eval("document.querySelector('.show-timer')?.dataset.status === 'ready'") == "true",
            "Назначение не запустило таймер");
        Click(".dock-tabs [aria-label=\"Аудио\"]");
        Console.WriteLine("WebView2: действие таймера привязано через меню слайда без запуска показа.");
    }
}
