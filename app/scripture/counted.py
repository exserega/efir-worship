"""Is the last number a verse, or does it count something?

"In Exodus chapter twenty, ten commandments were given" names no tenth verse. «В шестой главе Иоанна пять хлебов» — тоже.
The word after the number decides. The caller drops the doubt if the verse itself begins with that word.
"""
import re

COUNTED = frozenset("""
    people persons men women children kids guys years year months month weeks week days day hours hour minutes minute
    seconds times time things thing
""".split())
# These end in -s as well, but count nothing: "John three sixteen says", "Moses wrote".
VERBS = frozenset("""
    says reads tells teaches reminds declares states promises means gives shows begins starts speaks describes commands
    encourages calls invites warns explains comforts assures reveals brings asks answers helps adds continues follows leads
    points sums makes comes goes needs lets does writes puts wants talks challenges affirms confirms proves contains includes
    refers quotes records mentions announces urges instructs proclaims sets takes turns opens ends closes concludes sounds
    looks seems applies insists requires offers provides summarizes captures expresses demonstrates illustrates highlights
    emphasizes stands remains fits touches moves changes saves works celebrates paints holds carries presents introduces
    lies falls marks lays gets keeps finds leaves deals echoes repeats implies suggests indicates claims argues exhorts
    always perhaps sometimes besides yours ours theirs james moses thomas silas barnabas judas
""".split())
# After "chapter twenty ten" any word may be counted, except for these. Forms like "were" speak of several things.
AFTER_VERSE = frozenset("""
    a an the this that these those there here which who whoever whom whose what why how where when while since after before
    all every everyone everybody anyone each some many much no not never nothing only just like again yet though although
    thus truly indeed surely behold and but or for so because therefore if unless until as by with without in on at from to
    of about through over under into upon between then now also even
    i we you he she it they me us him them my your his her our their its
    is am was has had do did can could may might must shall should will would let lets
    come go going see hear listen look looking give make take keep seek trust love rejoice pray praise remember consider
    turn open find read reading say said tell teach wrote starting beginning please text
    god lord jesus christ paul peter moses david john church blessed
    today tonight o oh yes amen okay ok alright hallelujah uh um er ah
""".split())

THINGS = re.compile(
    r"(?:человек|люд|процент|рубл|тысяч|миллион|минут|секунд|недел|месяц|брат|сест|дет|раза?$|лет$|"
    r"д(?:ень|ня|ней)$|год(?:а|у|ов)?$|час(?:а|ов|у)?$|сын(?:а|ов|овей)$|"
    r"заповед|блаженств|прокажен|дев(?:а|ы|ушек)?$|хлеб|рыб|притч|отрок|церкв|труб|чаш|печат|всадник|стар(?:ец|ца|цев)|"
    r"ангел|апостол(?:а|ов)$|ученик(?:а|ов)$|камн|камей|колен|плод(?:а|ов)$|дар(?:а|ов)$|соглядата|разведчик|раб(?:а|ов)$|"
    r"талант|драхм|царе|царя$|жен$|муж(?:а|ей)$|животн|свидетел|звер|светильник|воин|стихов$|глав$)")
AFTER_RUSSIAN = frozenset("""
    а и но да или ли же бы ни не нет вот это этот эта эти то тот та те так там тут здесь все весь всякий каждый
    в во на к ко с со у о об от за из изо по под при пред перед над без для до между после через
    что чтобы дабы как когда где куда кто который какой если ибо потому поэтому посему итак тогда потом теперь ныне
    он она оно они мы вы я ты его ее их ему ей им нас нам вас вам меня мне тебя тебе себя
    наш наша наше ваш мой моя мое мои твой твоя самый самая самое очень
    будем будет буду будь будьте был была было есть может можно нужно пусть еще также только даже хотя притом впрочем
    разве неужели бог бога господь господа господи боже иисус иисуса христос павел апостол петр иоанн моисей давид
    говорит говорится написано сказано сказал сказала пишет писал читаем прочитаем читает звучит напоминает учит слово слова
    давайте друзья братья церковь аминь аллилуйя послушайте посмотрите смотрите слушайте откройте пожалуйста сегодня
""".split())


def english_thing(word, chapter):
    """`chapter`: the word "chapter" was said, but not "verse"."""
    plural = len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")) and word not in VERBS
    return bool(word) and (word in COUNTED or plural or chapter and word not in AFTER_VERSE)


def russian_thing(word, chapter):
    return bool(word) and (bool(THINGS.match(word)) or chapter and word not in AFTER_RUSSIAN)
