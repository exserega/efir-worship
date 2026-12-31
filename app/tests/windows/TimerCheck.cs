// Проверка в изолированном WebView2. Команды не назначают таймер на выходы.
internal static class TimerCheck
{
    internal static void Check(Func<string, string> eval, Action<Func<bool>, string> until)
    {
        void Click(string selector)
        {
            var element = "document.querySelector('" + selector + "')";
            until(() => eval(element + "?.disabled") == "false", selector);
            eval(element + ".click()");
        }

        Click(".dock-tabs [aria-label=\"Таймеры\"]");
        Click(".timer-panel header button");
        until(() => eval("!!document.querySelector('.timer-form')") == "true", "Форма таймера");
        eval("""
            (() => {
                const field = document.querySelector('.timer-form input');
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Репетиция');
                field.dispatchEvent(new Event('input', { bubbles: true }));
            })()
            """);
        Click(".timer-save");
        Click(".timer-digits");
        eval("""
            (() => {
                const field = document.querySelector('.timer-entry input');
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '2:30');
                field.dispatchEvent(new Event('input', { bubbles:true }));
            })()
            """);
        Click(".timer-entry [type=submit]");
        until(() => eval("document.querySelector('.timer-progress input')?.valueAsNumber") == "150",
            "Остаток до старта");
        Click(".timer-reset");
        until(() => eval("document.querySelector('.timer-progress input')?.valueAsNumber") == "240",
            "Исходная длительность");
        Click(".timer-toggle");
        Click(".timer-adjust [aria-label=\"Добавить время\"]");
        until(() => eval("document.querySelector('.timer-digits output')?.textContent.startsWith('4:1')") == "true",
            "Прибавление 15 секунд");
        Click(".timer-reset");
        until(() => eval("document.querySelector('.show-timer')?.dataset.status === 'ready'") == "true",
            "Сброс таймера");
        Click(".dock-tabs [aria-label=\"Аудио\"]");
        Console.WriteLine("WebView2: таймер создан, запущен, продлён и сброшен.");
    }
}
