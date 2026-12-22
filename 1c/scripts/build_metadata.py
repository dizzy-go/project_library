"""Generate a deterministic 1C 8.5 hierarchical XML configuration."""
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5
from xml.sax.saxutils import escape
import shutil

root = Path(__file__).resolve().parents[2]
seed = root / "build" / "seed"
dest = root / "1c" / "config"
shutil.copytree(seed, dest, dirs_exist_ok=True)
base = (seed / "Configuration.xml").read_text(encoding="utf-8-sig")
header = base.splitlines()[1]
registered = []


def uid(name):
    return str(uuid5(NAMESPACE_URL, "mirea/library-08:" + name))


def write(path, source):
    (dest / path).parent.mkdir(parents=True, exist_ok=True)
    (dest / path).write_text(source, encoding="utf-8")


def elem(name, value=""):
    return f"<{name}>{escape(str(value))}</{name}>" if value != "" else f"<{name}/>"


def props(name, label):
    return elem("Name", name) + ("<Synonym><v8:item><v8:lang>ru</v8:lang>"
        f"<v8:content>{escape(label)}</v8:content></v8:item></Synonym><Comment/>")


def field(owner, name, label, typ, tag="Attribute", required=False):
    if isinstance(typ, int):
        spec = ("<v8:Type>xs:string</v8:Type><v8:StringQualifiers>"
                 f"<v8:Length>{typ}</v8:Length><v8:AllowedLength>Variable</v8:AllowedLength>"
                 "</v8:StringQualifiers>")
    elif typ == "Date":
        spec = ("<v8:Type>xs:dateTime</v8:Type><v8:DateQualifiers>"
                 "<v8:DateFractions>Date</v8:DateFractions></v8:DateQualifiers>")
    elif typ == "Year":
        spec = ("<v8:Type>xs:decimal</v8:Type><v8:NumberQualifiers>"
                 "<v8:Digits>4</v8:Digits><v8:FractionDigits>0</v8:FractionDigits>"
                 "<v8:AllowedSign>Nonnegative</v8:AllowedSign></v8:NumberQualifiers>")
    else:
        spec = f"<v8:Type>cfg:{typ}</v8:Type>"
    fill = elem("FillChecking", "ShowError") if required else ""
    if tag == "Dimension":
        fill += elem("DenyIncompleteValues", "true")
    return (f'<{tag} uuid="{uid(owner+"."+name)}"><Properties>{props(name,label)}'
            f'<Type>{spec}</Type>{fill}</Properties></{tag}>')


def metadata(kind, directory, name, label, properties, children=None, types=()):
    full = kind + "." + name
    registered.append((kind, name))
    info = ""
    for category in types:
        type_name = f"{kind}{category}.{name}"
        info += (f'<xr:GeneratedType name="{type_name}" category="{category}">'
                 f'<xr:TypeId>{uid(type_name)}</xr:TypeId>'
                 f'<xr:ValueId>{uid(type_name+".value")}</xr:ValueId></xr:GeneratedType>')
    internal = f"<InternalInfo>{info}</InternalInfo>" if info else ""
    inner = f"<ChildObjects>{children}</ChildObjects>" if children is not None else ""
    write(f"{directory}/{name}.xml", '<?xml version="1.0" encoding="UTF-8"?>\n' + header +
        f'\n<{kind} uuid="{uid(full)}">{internal}<Properties>{props(name,label)}'
        f'{properties}</Properties>{inner}</{kind}>\n</MetaDataObject>\n')


def catalog(name, label, attributes, optional=()):
    properties = "".join(elem(k,v) for k,v in {
        "UseStandardCommands":"true","Hierarchical":"false","CodeLength":24,
        "CodeType":"String","CodeAllowedLength":"Variable","DescriptionLength":150,
        "CheckUnique":"true","Autonumbering":"true","EditType":"InDialog",
        "DefaultPresentation":"AsDescription",
    }.items())
    metadata("Catalog", "Catalogs", name, label, properties,
        "".join(field(name,*a,required=True) for a in attributes)
        + "".join(field(name,*a) for a in optional),
        ("Object","Ref","Selection","List","Manager"))


def document(name, label, attributes):
    properties = "".join(elem(k,v) for k,v in {
        "UseStandardCommands":"true","NumberType":"String","NumberLength":24,
        "NumberAllowedLength":"Variable","NumberPeriodicity":"Nonperiodical",
        "CheckUnique":"true","Autonumbering":"true","Posting":"Allow",
        "RealTimePosting":"Deny","RegisterRecordsDeletion":"AutoDeleteOnUnpost",
        "RegisterRecordsWritingOnPost":"WriteSelected","PostInPrivilegedMode":"false",
        "UnpostInPrivilegedMode":"false",
    }.items())
    metadata("Document", "Documents", name, label, properties,
        "".join(field(name,*a,required=True) for a in attributes),
        ("Object","Ref","Selection","List","Manager"))


catalog("Авторы","Авторы",[])
catalog("УчебныеГруппы","Учебные группы",[])
catalog("Книги","Книги",[("Автор","Автор","CatalogRef.Авторы"),("Год","Год издания","Year"),("УДК","УДК",32)])
catalog("ЭкземплярыКниг","Экземпляры книг",[("Книга","Книга","CatalogRef.Книги")])
catalog("Читатели","Читатели",[("УчебнаяГруппа","Учебная группа","CatalogRef.УчебныеГруппы")],
    [("Телефон","Телефон",16),("ЭлектроннаяПочта","Электронная почта",254),
     ("ИсточникСайта","Сервер регистрации",12)])
document("ВыдачаКниги","Выдача книги",[
    ("Экземпляр","Экземпляр","CatalogRef.ЭкземплярыКниг"),
    ("Читатель","Читатель","CatalogRef.Читатели"),("СрокВозврата","Срок возврата","Date")])
document("ВозвратКниги","Возврат книги",[("Выдача","Выдача","DocumentRef.ВыдачаКниги")])

register = "Выдачи"
register_fields = [
    ("Выдача","Выдача","DocumentRef.ВыдачаКниги","Dimension"),
    ("Экземпляр","Экземпляр","CatalogRef.ЭкземплярыКниг","Resource"),
    ("Читатель","Читатель","CatalogRef.Читатели","Resource"),
    ("ДатаВыдачи","Дата выдачи","Date","Resource"),
    ("СрокВозврата","Срок возврата","Date","Resource"),
    ("ДатаВозврата","Дата возврата","Date","Resource"),
    ("Возврат","Возврат","DocumentRef.ВозвратКниги","Resource"),
]
metadata("InformationRegister", "InformationRegisters", register, "Выдачи",
    elem("InformationRegisterPeriodicity","Nonperiodical")+elem("WriteMode","Independent"),
    "".join(field(register,*a) for a in register_fields),
    ("Record","Manager","Selection","List","RecordSet","RecordKey","RecordManager"))

metadata("CommonModule","CommonModules","БиблиотечныеОперации","Библиотечные операции",
    "".join(elem(k,v) for k,v in {"Global":"false","Server":"true",
        "ServerCall":"true","Privileged":"false","ReturnValuesReuse":"DontUse"}.items()))

metadata("Subsystem","Subsystems","Библиотека","Библиотека",
    elem("IncludeInCommandInterface","true") +
    "<Content>" + "".join(f'<xr:Item xsi:type="xr:MDObjectRef">{kind}.{name}</xr:Item>'
                          for kind,name in registered if kind in ("Catalog","Document","Report","DataProcessor"))
    + "</Content>", "")

configuration = base.replace("<Name>Конфигурация</Name>", "<Name>Библиотека</Name>", 1)
configuration = configuration.replace("<Synonym/>",
    "<Synonym><v8:item><v8:lang>ru</v8:lang><v8:content>Библиотека: выдача и просрочки</v8:content></v8:item></Synonym>",1)
configuration = configuration.replace("<Version/>", "<Version>0.1.0</Version>",1)
configuration = configuration.replace("</ChildObjects>",
    "".join(f"\n\t\t\t<{kind}>{name}</{kind}>" for kind,name in registered)+"\n\t\t</ChildObjects>",1)
write("Configuration.xml", configuration)
