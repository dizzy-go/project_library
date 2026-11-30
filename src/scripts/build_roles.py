"""Add access roles to the imported configuration source."""
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

root = Path(__file__).resolve().parents[2] / "src/1c/config"
configuration = root / "Configuration.xml"
source = configuration.read_text(encoding="utf-8")
header = source.splitlines()[1]
catalogs = ("Авторы","УчебныеГруппы","Книги","ЭкземплярыКниг","Читатели")
documents = ("ВыдачаКниги","ВозвратКниги")
catalog_ops = ["Read","View","InputByString","Insert","Update","Edit","InteractiveInsert"]
doc_ops = catalog_ops + ["Posting","UndoPosting","InteractivePosting","InteractivePostingRegular","InteractiveUndoPosting"]
runtime = ["ThinClient","ThickClient","MainWindowModeNormal","SaveUserData","Output"]

for name, is_admin in [("Администратор",True),("Библиотекарь",False)]:
    folder = root / "Roles" / name / "Ext"
    folder.mkdir(parents=True,exist_ok=True)
    identifier = uuid5(NAMESPACE_URL, f"mirea/library-08:Role.{name}")
    (root / "Roles" / f"{name}.xml").write_text(f"""<?xml version="1.0" encoding="UTF-8"?>
{header}
<Role uuid="{identifier}"><Properties><Name>{name}</Name><Synonym><v8:item>
<v8:lang>ru</v8:lang><v8:content>{name}</v8:content></v8:item></Synonym><Comment/></Properties></Role>
</MetaDataObject>
""",encoding="utf-8")
    rights = {"Configuration.Библиотека": runtime.copy()}
    if is_admin:
        rights["Configuration.Библиотека"] += ["Administration","DataAdministration",
            "UpdateDataBaseConfiguration","EventLog","ActiveUsers","ExclusiveMode"]
    for catalog in catalogs:
        rights[f"Catalog.{catalog}"] = catalog_ops.copy()
        if is_admin:
            rights[f"Catalog.{catalog}"] += ["InteractiveSetDeletionMark","InteractiveClearDeletionMark"]
    for document in documents:
        rights[f"Document.{document}"] = doc_ops.copy()
    rights["InformationRegister.Выдачи"] = ["Read","Update"]
    rights["Report.Просрочки"] = ["Use","View"]
    if is_admin:
        rights["DataProcessor.ОбменCSV"] = ["Use","View"]
    content = "\n".join(f"<object><name>{obj}</name>"+
        "".join(f"<right><name>{right}</name><value>true</value></right>" for right in permissions)
        +"</object>" for obj, permissions in rights.items())
    (folder / "Rights.xml").write_text(f"""<?xml version="1.0" encoding="UTF-8"?>
<Rights xmlns="http://v8.1c.ru/8.2/roles" xmlns:xs="http://www.w3.org/2001/XMLSchema"
 xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="Rights" version="2.21">
<setForNewObjects>false</setForNewObjects><setForAttributesByDefault>true</setForAttributesByDefault>
<independentRightsOfChildObjects>false</independentRightsOfChildObjects>
{content}
</Rights>
""",encoding="utf-8")
if "<Role>Администратор</Role>" not in source:
    source = source.replace("<CommonModule>", "<Role>Администратор</Role>\n\t\t\t<Role>Библиотекарь</Role>\n\t\t\t<CommonModule>",1)
configuration.write_text(source, encoding="utf-8")
