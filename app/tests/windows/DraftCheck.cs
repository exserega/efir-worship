// Перезагрузка скрытого пульта без сохранения в библиотеку.
internal static class DraftCheck
{
    internal static void Check(Func<string, string> eval, Action<Func<bool>, string> until, bool leaveDraft)
    {
        void Click(string selector)
        {
            var element = "document.querySelector('" + selector + "')";
            until(() => eval(element + "?.disabled") == "false", selector);
            eval(element + ".click()");
        }
        const string editor = "button[title=\"Редактировать выбранный слайд (F2)\"]";
        const string input = "document.querySelector('.studio-fields textarea')";
        Click(editor);
        if (leaveDraft)
        {
            until(() => eval(input + "?.disabled") == "false", "Текст первого слайда");
            eval("""
            (() => {
                const text = document.querySelector('.studio-fields textarea');
                Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(text, 'Черновик WebView2');
                text.dispatchEvent(new Event('input', {bubbles:true}));
            })()
            """);
            until(() => eval("!!document.querySelector('.studio-save-status[data-backup]')") == "true",
                  "Локальная запись в профиле WebView2");
            return;
        }
        until(() => eval("document.querySelector('.draft-dialog')?.textContent.includes('Черновик WebView2')") == "true",
              "Сравнение локального черновика с оригиналом");
        Click(".draft-dialog footer .primary");
        until(() => eval(input + "?.value === 'Черновик WebView2'") == "true", "Возврат текста");
        Click(".studio-top > button");
        Click(".editor-leave footer .discard");
        until(() => eval("!!document.querySelector('.studio-editor')") == "false", "Закрытие редактора");
        Console.WriteLine("WebView2: черновик восстановлен после перезагрузки пульта.");
    }
}
