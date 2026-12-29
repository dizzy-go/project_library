import type { Book } from "./reader";

// Historical key for the local art collection. Resolve the visible edition in showcase.ts.
const editions = new Map<string, { isbn: string; source: string }>([
  [
    "Александр Пушкин|Капитанская дочка",
    {
      isbn: "978-5-389-25405-3",
      source: "https://azbooka.ru/books/kapitanskaya-dochka-fsol",
    },
  ],
  [
    "Александр Пушкин|Евгений Онегин",
    {
      isbn: "978-5-389-24527-3",
      source: "https://azbooka.ru/books/evgeniy-onegin",
    },
  ],
  [
    "Александр Пушкин|Пиковая дама",
    {
      isbn: "978-5-04-092307-6",
      source: "https://eksmo.ru/book/pikovaya-dama-ITD897545/",
    },
  ],
  [
    "Николай Гоголь|Мёртвые души",
    {
      isbn: "978-5-389-04731-0",
      source: "https://azbooka.ru/books/mertvye-dushi-5gwn",
    },
  ],
  [
    "Николай Гоголь|Ревизор",
    {
      isbn: "978-5-389-02530-1",
      source: "https://azbooka.ru/books/revizor-r0z1",
    },
  ],
  [
    "Николай Гоголь|Шинель",
    {
      isbn: "978-5-699-94168-1",
      source: "https://eksmo.ru/book/shinel-ITD839991/",
    },
  ],
  [
    "Николай Гоголь|Тарас Бульба",
    {
      isbn: "978-5-389-03075-6",
      source: "https://azbooka.ru/books/taras-bulba-ufxw",
    },
  ],
  [
    "Михаил Лермонтов|Герой нашего времени",
    {
      isbn: "978-5-389-18900-3",
      source: "https://azbooka.ru/books/geroy-nashego-vremeni",
    },
  ],
  [
    "Михаил Лермонтов|Мцыри",
    {
      isbn: "978-5-04-116633-5",
      source: "https://eksmo.ru/book/mtsyri-stikhotvoreniya-poemy-ITD1120944/",
    },
  ],
  [
    "Иван Тургенев|Отцы и дети",
    {
      isbn: "978-5-389-02683-4",
      source: "https://azbooka.ru/books/ottsy-i-deti-gz1y",
    },
  ],
  [
    "Иван Тургенев|Муму",
    { isbn: "978-5-389-11506-4", source: "https://azbooka.ru/books/mumu-91sw" },
  ],
  [
    "Иван Тургенев|Дворянское гнездо",
    {
      isbn: "978-5-04-211429-8",
      source: "https://eksmo.ru/book/dvoryanskoe-gnezdo-ITD1416216/",
    },
  ],
  [
    "Иван Тургенев|Рудин",
    {
      isbn: "978-5-389-03140-1",
      source: "https://azbooka.ru/books/rudin-vxqk",
    },
  ],
  [
    "Фёдор Достоевский|Преступление и наказание",
    {
      isbn: "978-5-389-02279-9",
      source: "https://azbooka.ru/books/prestuplenie-i-nakazanie-t2qp",
    },
  ],
  [
    "Фёдор Достоевский|Идиот",
    {
      isbn: "978-5-389-10472-3",
      source: "https://azbooka.ru/books/idiot-wmds",
    },
  ],
  [
    "Фёдор Достоевский|Братья Карамазовы",
    {
      isbn: "978-5-389-15519-0",
      source: "https://azbooka.ru/books/bratya-karamazovy-snvr",
    },
  ],
  [
    "Фёдор Достоевский|Бедные люди",
    {
      isbn: "978-5-389-09710-0",
      source: "https://azbooka.ru/books/bednye-lyudi-nqhl",
    },
  ],
  [
    "Лев Толстой|Война и мир",
    {
      isbn: "978-5-04-242750-3",
      source: "https://eksmo.ru/book/voyna-i-mir-v-odnom-tome-ITD1491800/",
    },
  ],
  [
    "Лев Толстой|Анна Каренина",
    {
      isbn: "978-5-389-19086-3",
      source: "https://azbooka.ru/books/anna-karenina",
    },
  ],
  [
    "Лев Толстой|Воскресение",
    {
      isbn: "978-5-389-23031-6",
      source: "https://azbooka.ru/books/voskresenie",
    },
  ],
  [
    "Лев Толстой|Смерть Ивана Ильича",
    {
      isbn: "978-5-17-193646-4",
      source: "https://ast.ru/book/smert-ivana-ilicha-904792/",
    },
  ],
  [
    "Антон Чехов|Вишнёвый сад",
    {
      isbn: "978-5-389-04919-2",
      source: "https://azbooka.ru/books/vishnevyy-sad-v8uh",
    },
  ],
  [
    "Антон Чехов|Чайка",
    {
      isbn: "978-5-04-204212-6",
      source: "https://eksmo.ru/book/chayka-ITD1397002/",
    },
  ],
  [
    "Антон Чехов|Дама с собачкой",
    {
      isbn: "978-5-389-04733-4",
      source: "https://azbooka.ru/books/dama-s-sobachkoy-axmf",
    },
  ],
  [
    "Антон Чехов|Человек в футляре",
    {
      isbn: "978-5-699-91861-4",
      source: "https://eksmo.ru/book/chelovek-v-futlyare-ITD827502/",
    },
  ],
  [
    "Антон Чехов|Палата № 6",
    { isbn: "978-5-389-23268-6", source: "https://azbooka.ru/books/palata-6" },
  ],
  [
    "Иван Гончаров|Обломов",
    { isbn: "978-5-389-20451-5", source: "https://azbooka.ru/books/oblomov" },
  ],
  [
    "Иван Гончаров|Обыкновенная история",
    {
      isbn: "978-5-17-139544-5",
      source: "https://ast.ru/book/obyknovennaya-istoriya-860531/",
    },
  ],
  [
    "Александр Островский|Гроза",
    {
      isbn: "978-5-04-189720-8",
      source: "https://eksmo.ru/book/groza-ITD1349881/",
    },
  ],
  [
    "Александр Островский|Бесприданница",
    {
      isbn: "978-5-699-91417-3",
      source: "https://eksmo.ru/book/bespridannitsa-ITD825884/",
    },
  ],
  [
    "Николай Лесков|Левша",
    { isbn: "978-5-389-19632-2", source: "https://azbooka.ru/books/levsha" },
  ],
  [
    "Николай Лесков|Очарованный странник",
    {
      isbn: "978-5-04-189735-2",
      source: "https://eksmo.ru/book/ocharovannyy-strannik-ITD1349900/",
    },
  ],
  [
    "Александр Куприн|Гранатовый браслет",
    {
      isbn: "978-5-389-17297-5",
      source: "https://azbooka.ru/books/granatovyy-braslet",
    },
  ],
  [
    "Александр Куприн|Олеся",
    {
      isbn: "978-5-04-193591-7",
      source: "https://eksmo.ru/book/olesya-ITD1364297/",
    },
  ],
  [
    "Александр Куприн|Поединок",
    {
      isbn: "978-5-17-111085-7",
      source: "https://ast.ru/book/poedinok-839215/",
    },
  ],
  [
    "Иван Бунин|Господин из Сан-Франциско",
    {
      isbn: "978-5-04-201327-0",
      source: "https://eksmo.ru/book/gospodin-iz-san-frantsisko-ITD1389850/",
    },
  ],
  [
    "Иван Бунин|Жизнь Арсеньева",
    {
      isbn: "978-5-04-211425-0",
      source: "https://eksmo.ru/book/zhizn-arseneva-ITD1416211/",
    },
  ],
  [
    "Михаил Булгаков|Мастер и Маргарита",
    {
      isbn: "978-5-389-17142-8",
      source: "https://azbooka.ru/books/master-i-margarita",
    },
  ],
  [
    "Михаил Булгаков|Белая гвардия",
    {
      isbn: "978-5-389-16430-7",
      source: "https://azbooka.ru/books/belaya-gvardiya",
    },
  ],
  [
    "Михаил Булгаков|Собачье сердце",
    {
      isbn: "978-5-389-28122-6",
      source: "https://azbooka.ru/books/sobache-serdtse",
    },
  ],
  [
    "Максим Горький|На дне",
    {
      isbn: "978-5-389-03077-0",
      source: "https://azbooka.ru/books/na-dne-kd0m",
    },
  ],
  [
    "Максим Горький|Детство",
    {
      isbn: "978-5-04-099804-3",
      source: "https://eksmo.ru/book/detstvo-il-n-tyrsy-ITD944826/",
    },
  ],
  [
    "Михаил Салтыков-Щедрин|История одного города",
    {
      isbn: "978-5-389-02452-6",
      source: "https://azbooka.ru/books/istoriya-odnogo-goroda-b6i5",
    },
  ],
  [
    "Михаил Салтыков-Щедрин|Господа Головлёвы",
    {
      isbn: "978-5-389-16761-2",
      source: "https://azbooka.ru/books/gospoda-golovlevy",
    },
  ],
  [
    "Владимир Короленко|В дурном обществе",
    {
      isbn: "978-5-17-068395-6",
      source: "https://ast.ru/book/v-durnom-obshchestve-008053/",
    },
  ],
  [
    "Сергей Аксаков|Аленький цветочек",
    {
      isbn: "978-5-389-23775-9",
      source: "https://azbooka.ru/books/alenkiy-tsvetochek",
    },
  ],
  [
    "Александр Грибоедов|Горе от ума",
    {
      isbn: "978-5-389-10950-6",
      source: "https://azbooka.ru/books/gore-ot-uma-ykqz",
    },
  ],
  [
    "Александр Радищев|Путешествие из Петербурга в Москву",
    {
      isbn: "978-5-389-10479-2",
      source:
        "https://azbooka.ru/books/puteshestvie-iz-peterburga-v-moskvu-xbwn",
    },
  ],
]);

export function localEdition(book: Book) {
  return editions.get(book.author + "|" + book.title);
}
