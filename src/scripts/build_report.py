"""Append report and CSV utility metadata to the base configuration."""
from pathlib import Path
from xml.sax.saxutils import escape
import runpy

root = Path(__file__).resolve().parents[2]
ns = runpy.run_path(str(Path(__file__).with_name("build_metadata.py")))
dest = ns["dest"]
metadata, write, elem, props, uid = (ns[k] for k in ("metadata","write","elem","props","uid"))
header = ns["header"]
query = (root / "spec" / "report-query.txt").read_text(encoding="utf8").strip()
module = dest / "CommonModules/БиблиотечныеОперации/Ext/Module.bsl"
text = module.read_text(encoding="utf-8")
start = text.index('\tЗапрос = Новый Запрос(', text.index('Функция ДанныеПросрочек('))
end = text.index('\n\tЗапрос.УстановитьПараметр("НаДату"', start)
ordered = query + "\nУПОРЯДОЧИТЬ ПО ИдентификаторЧитателя, КодЭкземпляра, НомерВыдачи"
text = text[:start] + '\tЗапрос = Новый Запрос(\n\t"' + '\n\t|'.join(ordered.replace(chr(34),chr(34)*2).splitlines()) + '");' + text[end:]
module.write_text(text, encoding="utf-8")


def local(label):
    return f"<v8:item><v8:lang>ru</v8:lang><v8:content>{escape(label)}</v8:content></v8:item>"


def child(kind, name, label, settings):
    return f'<{kind} uuid="{uid(kind+"."+name)}"><Properties>{props(name,label)}{settings}</Properties></{kind}>'


def descriptor(path, definition):
    write(path, '<?xml version="1.0" encoding="UTF-8"?>\n'+header+'\n'+definition+'\n</MetaDataObject>\n')


template = "ОсновнаяСхема"
metadata("Report","Reports","Просрочки","Просрочки",elem("UseStandardCommands","true") +
         elem("MainDataCompositionSchema",f"Report.Просрочки.Template.{template}"),
         elem("Template",template), ("Object","Manager"))
descriptor(f"Reports/Просрочки/Templates/{template}.xml",
           child("Template",template,"Основная схема",elem("TemplateType","DataCompositionSchema")))
fields = {
    "ИдентификаторЧитателя":"Код читателя", "Читатель":"Читатель",
    "Группа":"Учебная группа", "КодЭкземпляра":"Код экземпляра",
    "КодКниги":"Код книги", "Книга":"Книга", "Автор":"Автор", "УДК":"УДК",
    "НомерВыдачи":"Номер выдачи", "ДатаВыдачи":"Дата выдачи",
    "СрокВозврата":"Срок возврата", "Активная":"Активная выдача",
    "РазностьДней":"Дней просрочки", "Статус":"Статус",
}
field_xml = "\n".join(f'<field xsi:type="DataSetFieldField"><dataPath>{k}</dataPath><field>{k}</field>'
                      f'<title xsi:type="v8:LocalStringType">{local(v)}</title></field>'
                      for k,v in fields.items())
dcs = "http://v8.1c.ru/8.1/data-composition-system/"
xsi = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xs="http://www.w3.org/2001/XMLSchema"'
v8ns = 'xmlns:v8="http://v8.1c.ru/8.1/data/core"'
date_type = "<v8:Type>xs:dateTime</v8:Type><v8:DateQualifiers><v8:DateFractions>Date</v8:DateFractions></v8:DateQualifiers>"
scope = "2026-11-30T00:00:00"
filters = [("РазностьДней","Greater","decimal","0",True), ("Группа","Equal","string","",False),
           ("Автор","Equal","string","",False), ("УДК","Equal","string","",False),
           ("ДатаВыдачи","GreaterOrEqual","dateTime","2026-01-01T00:00:00",False),
           ("ДатаВыдачи","LessOrEqual","dateTime",scope,False),
           ("РазностьДней","LessOrEqual","decimal","30",False),
           ("Активная","Equal","boolean","true",False)]


def variant(name, title, columns, grouping=()):
    select = "".join(f'<dcsset:item xsi:type="dcsset:SelectedItemField"><dcsset:field>{f}</dcsset:field></dcsset:item>'
                     for f in columns)
    comparisons = "".join(f'<dcsset:item xsi:type="dcsset:FilterItemComparison">'
                          f'<dcsset:use>{str(enabled).lower()}</dcsset:use>'
                          f'<dcsset:left xsi:type="dcscor:Field">{f}</dcsset:left>'
                          f'<dcsset:comparisonType>{op}</dcsset:comparisonType>'
                          f'<dcsset:right xsi:type="xs:{typ}">{value}</dcsset:right>'
                          f'<dcsset:viewMode>Normal</dcsset:viewMode><dcsset:userSettingID>{uid(name+str(i))}</dcsset:userSettingID>'
                          f'</dcsset:item>' for i,(f,op,typ,value,enabled) in enumerate(filters))
    group = "".join(f'<dcsset:item xsi:type="dcsset:GroupItemField"><dcsset:field>{f}</dcsset:field>'
                    '<dcsset:groupType>Items</dcsset:groupType><dcsset:periodAdditionType>None</dcsset:periodAdditionType>'
                    '</dcsset:item>' for f in grouping)
    return f"""<settingsVariant><dcsset:name>{name}</dcsset:name>
<dcsset:presentation xsi:type="v8:LocalStringType">{local(title)}</dcsset:presentation>
<dcsset:settings><dcsset:selection>{select}</dcsset:selection><dcsset:filter>{comparisons}</dcsset:filter>
<dcsset:dataParameters><dcscor:item xsi:type="dcsset:SettingsParameterValue"><dcscor:parameter>НаДату</dcscor:parameter>
<dcscor:value xsi:type="xs:dateTime">{scope}</dcscor:value><dcsset:viewMode>QuickAccess</dcsset:viewMode>
<dcsset:userSettingID>{uid(name+"asof")}</dcsset:userSettingID></dcscor:item></dcsset:dataParameters>
<dcsset:item xsi:type="dcsset:StructureItemGroup">{('<dcsset:groupItems>'+group+'</dcsset:groupItems>') if group else ''}
<dcsset:order><dcsset:item xsi:type="dcsset:OrderItemAuto"/></dcsset:order>
<dcsset:selection><dcsset:item xsi:type="dcsset:SelectedItemAuto"/></dcsset:selection>
</dcsset:item></dcsset:settings></settingsVariant>"""


variants = [
    variant("Детально","Выдачи с просрочкой",("НомерВыдачи","ИдентификаторЧитателя","Читатель",
            "КодЭкземпляра","Книга","СрокВозврата","Статус","РазностьДней")),
    variant("Читатели","По читателям",("ИдентификаторЧитателя","Читатель","РазностьДней"),("ИдентификаторЧитателя","Читатель")),
    variant("Книги","По книгам",("КодКниги","Книга","РазностьДней"),("КодКниги","Книга")),
]
write(f"Reports/Просрочки/Templates/{template}/Ext/Template.xml", f"""<?xml version="1.0" encoding="UTF-8"?>
<DataCompositionSchema xmlns="{dcs}schema" xmlns:dcscor="{dcs}core" xmlns:dcsset="{dcs}settings"
 {v8ns} {xsi}>
<dataSource><name>Локальный</name><dataSourceType>Local</dataSourceType></dataSource>
<dataSet xsi:type="DataSetQuery"><name>Выдачи</name>{field_xml}
<dataSource>Локальный</dataSource><query>{escape(query)}</query></dataSet>
<totalField><dataPath>РазностьДней</dataPath><expression>Сумма(РазностьДней)</expression></totalField>
<parameter><name>НаДату</name><title xsi:type="v8:LocalStringType">{local("Контрольная дата")}</title>
<valueType>{date_type}</valueType><value xsi:type="xs:dateTime">{scope}</value><useRestriction>false</useRestriction>
</parameter>{chr(10).join(variants)}
</DataCompositionSchema>
""")

metadata("DataProcessor","DataProcessors","ОбменCSV","Обмен CSV и показатели",
         elem("UseStandardCommands","true")+elem("DefaultForm","DataProcessor.ОбменCSV.Form.Форма"),
         elem("Form","Форма"),("Object","Manager"))
platform_purpose = ('<UsePurposes><v8:Value xsi:type="app:ApplicationUsePurpose">'
                    'PlatformApplication</v8:Value></UsePurposes>')
descriptor("DataProcessors/ОбменCSV/Forms/Форма.xml",
           child("Form","Форма","Обмен CSV и показатели",elem("FormType","Managed")+platform_purpose))

number_type = ("<v8:Type>xs:decimal</v8:Type><v8:NumberQualifiers><v8:Digits>6</v8:Digits>"
               "<v8:FractionDigits>0</v8:FractionDigits><v8:AllowedSign>Nonnegative</v8:AllowedSign></v8:NumberQualifiers>")
attributes = [
    ("Папка","Папка с CSV","String"), ("ПутьЭкспорта","Путь к файлу экспорта CSV","String"),
    ("НаДату","Контрольная дата","Date"), ("НачалоПериода","Дата выдачи от","Date"),
    ("КонецПериода","Дата выдачи до","Date"), ("Группа","Учебная группа","String"),
    ("Автор","Автор","String"), ("УДК","УДК","String"), ("МинДней","Минимум дней просрочки","Number"),
    ("МаксДней","Максимум дней (0 — без ограничения)","Number"), ("Топ","Размер ТОП","Number"),
    ("ТолькоАктивные","Только активные просрочки","Boolean"), ("Протокол","Результат","Long"),
]
types = {"String":"<v8:Type>xs:string</v8:Type>", "Long":"<v8:Type>xs:string</v8:Type>",
         "Date":date_type, "Number":number_type, "Boolean":"<v8:Type>xs:boolean</v8:Type>"}
commands = [
    ("Загрузить","Загрузить CSV"),("Посчитать","Рассчитать показатели"),
    ("Экспортировать","Экспортировать CSV"),("ОткрытьОтчет","Открыть отчёт СКД"),
]
attr_xml = "".join(f'<Attribute name="{k}" id="{i}"><Title>{local(label)}</Title><Type>{types[typ]}</Type></Attribute>'
                   for i,(k,label,typ) in enumerate(attributes,1))
button_xml = "".join(f'<Button name="{k}Кнопка" id="{i}"><Type>CommandBarButton</Type>'
                     f'<CommandName>Form.Command.{k}</CommandName></Button>'
                    for i,(k,label) in enumerate(commands,1))
inputs = []
for i,(k,label,typ) in enumerate(attributes,10):
    tag = "CheckBoxField" if typ == "Boolean" else "InputField"
    options = "<MultiLine>true</MultiLine><Height>12</Height><ReadOnly>true</ReadOnly>" if typ == "Long" else ""
    inputs.append(f'<{tag} name="{k}" id="{i}"><DataPath>{k}</DataPath>{options}</{tag}>')
cmds = "".join(f'<Command name="{k}" id="{i}"><Title>{local(label)}</Title><Action>{k}</Action></Command>'
               for i,(k,label) in enumerate(commands,1))
write("DataProcessors/ОбменCSV/Forms/Форма/Ext/Form.xml", f"""<?xml version="1.0" encoding="UTF-8"?>
<Form xmlns="http://v8.1c.ru/8.3/xcf/logform" {v8ns} {xsi} version="2.21">
<AutoCommandBar name="ФормаКоманднаяПанель" id="-1"><ChildItems>{button_xml}</ChildItems></AutoCommandBar>
<Events><Event name="OnCreateAtServer">ПриСозданииНаСервере</Event></Events>
<ChildItems>{''.join(inputs)}</ChildItems>
<Attributes>{attr_xml}</Attributes><Commands>{cmds}</Commands>
</Form>
""")

config = (dest / "Configuration.xml").read_text(encoding="utf-8")
subsystem = dest / "Subsystems" / "Библиотека.xml"
subsystem.write_text(subsystem.read_text(encoding="utf8").replace("</Content>",
    '<xr:Item xsi:type="xr:MDObjectRef">Report.Просрочки</xr:Item>'
    '<xr:Item xsi:type="xr:MDObjectRef">DataProcessor.ОбменCSV</xr:Item></Content>'), encoding="utf-8")
write("Configuration.xml", config.replace("</ChildObjects>",
    "\n\t\t\t<Report>Просрочки</Report>\n\t\t\t<DataProcessor>ОбменCSV</DataProcessor>\n\t\t</ChildObjects>",1))
