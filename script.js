// Инициализация графа
var graph = new LGraph();
var canvas = new LGraphCanvas("#mycanvas", graph);

// Автоматически подстраиваем размер холста под окно браузера
window.addEventListener("resize", function() {
    canvas.resize(window.innerWidth, window.innerHeight - 250);
});
canvas.resize(window.innerWidth, window.innerHeight - 250);

// ====================================================================
// ИСПРАВЛЕНИЕ КОНТЕКСТНОГО МЕНЮ (ФИЛЬТРАЦИЯ И ПЕРЕВОД)
// ====================================================================
canvas.getMenuOptions = function() {
    return [
        { content: "Добавить ноду C++", has_submenu: true, callback: canvas.processContextMenu }
    ];
};

function createCustomMenu(event, targetCanvas, targetGraph) {
    // Умная проверка: берем тот холст, откуда вызвали меню (или основной по умолчанию)
    var activeCanvas = targetCanvas || canvas;
    var activeGraph = targetGraph || graph;

    var filteredOptions = [];
    
    for (var i in LiteGraph.registered_node_types) {
        if (i.indexOf("Компоненты C++/") === 0) {
            var path = i.split("/");
            var categoryName = path[1]; 
            
            if (filteredOptions.indexOf(categoryName) === -1) {
                filteredOptions.push(categoryName);
            }
        }
    }

    var menuItems = filteredOptions.map(function(cat) {
        return {
            content: cat,
            has_submenu: true,
            callback: function(item, options, e) {
                var nodesInCat = [];
                for (var type in LiteGraph.registered_node_types) {
                    if (type.indexOf("Компоненты C++/" + cat + "/") === 0) {
                        nodesInCat.push({
                            content: type.split("/").pop(),
                            callback: (function(t) {
                                return function(item, opt, ev) {
                                    var n = LiteGraph.createNode(t);
                                    if (n) {
                                        // Добавляем ноду строго в активный холст!
                                        n.pos = activeCanvas.convertEventToCanvasOffset(ev);
                                        activeGraph.add(n);
                                    }
                                };
                            })(type)
                        });
                    }
                }
                new LiteGraph.ContextMenu(nodesInCat, { event: e, parentMenu: options.current_menu });
            }
        };
    });

    new LiteGraph.ContextMenu(menuItems, { event: event });
}

var originalProcessContextMenu = canvas.processContextMenu;
canvas.processContextMenu = function(node, event, options) {
    if (!node) {
        createCustomMenu(event, canvas, graph); // Передаем основной граф
        return;
    }
    originalProcessContextMenu.apply(this, arguments);
};

function showNodeMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    if (canvas) {
        createCustomMenu(event, canvas, graph);
    }
}

function showNodeMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    if (canvas) {
        createCustomMenu(event);
    }
}

canvas.showSearchBox = function(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    return false;
};

canvas.onDblClick = function(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    return false;
};

// ====================================================================
// ФИЛЬТРАЦИЯ ВНУТРЕННЕГО ПОИСКА
// ====================================================================
var originalShowSearchBox = canvas.showSearchBox;
canvas.showSearchBox = function(event) {
    originalShowSearchBox.apply(this, arguments);
    
    var searchWidget = this.search_box;
    if (searchWidget && searchWidget.options) {
        searchWidget.options = searchWidget.options.filter(function(option) {
            return option.indexOf("Ввод и Вывод/") === 0;
        });
    }
};

// ====================================================================
// СИСТЕМА ПОДСКАЗОК (Tooltips) ПРИ НАВЕДЕНИИ
// ====================================================================
var originalDrawTooltip = canvas.drawTooltip;
canvas.drawTooltip = function(ctx, text, pos) {
    var node = this.graph.getNodeOnPos(this.graph_mouse[0], this.graph_mouse[1], this.visible_nodes);
    if (node && node.desc) {
        text = node.desc; 
    }
    if (text) {
        ctx.save();
        ctx.font = "14px Arial";
        var width = ctx.measureText(text).width + 20;
        ctx.fillStyle = "#1e1e1e";
        ctx.strokeStyle = "#555";
        ctx.beginPath();
        ctx.roundRect(pos[0] + 15, pos[1] + 15, width, 28, [4]);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#eee";
        ctx.fillText(text, pos[0] + 25, pos[1] + 34);
        ctx.restore();
    }
};

// ====================================================================
// РЕГИСТРАЦИЯ НАШИХ НАСТРОЕННЫХ C++ НОД
// ====================================================================
function createDataTypeNode(typeName, defaultVal) {
    return function() {
        this.title = "Переменная (" + typeName + ")";
        this.color = "#294d3a"; 
        
        this.value_widget = this.addWidget("text", "Значение", defaultVal, function(v) { 
            this.properties.value = v; 
            
            if (this.graph && this.outputs && this.outputs[0] && this.outputs[0].links) {
                this.outputs[0].links.forEach(function(linkId) {
                    let link = this.graph.links[linkId];
                    if (link) {
                        let targetNode = this.graph.getNodeById(link.target_id);
                        if (targetNode && typeof targetNode.onConnectedValueChange === "function") {
                            targetNode.onConnectedValueChange(link.target_slot, v);
                        }
                    }
                }.bind(this));
            }
        }.bind(this));
        
        this.addInput("cin", "stream");
        
        let portType = "number"; 
        if (typeName === "bool") {
            portType = "boolean"; 
        } else if (typeName === "char" || typeName === "str" || typeName === "string") {
            portType = "string";  
        }
        
        this.addOutput("Значение", portType);
        
        this.properties = { 
            value: defaultVal,
            cppType: typeName,
            isUsingCin: false,
            cinNodeId: null
        };

        this.onConnectionsChange = function(type, index, connected, link_info) {
            if (type === LiteGraph.INPUT && index === 0) {
                let isCinActive = false;
                
                if (connected && link_info) {
                    this.properties.isUsingCin = true;
                    this.properties.cinNodeId = link_info.origin_id;
                    isCinActive = true;
                    if (this.value_widget) {
                        this.value_widget.disabled = true; 
                        this.value_widget.value = "input_" + link_info.origin_id; 
                    }
                } else {
                    this.properties.isUsingCin = false;
                    this.properties.cinNodeId = null;
                    isCinActive = false;
                    if (this.value_widget) {
                        this.value_widget.disabled = false; 
                        this.value_widget.value = this.properties.value || defaultVal; 
                    }
                }
                
                // НОВОЕ: Оповещаем все ноды, которые подключены к нашему выходу, о статусе cin
                if (this.graph && this.outputs && this.outputs[0] && this.outputs[0].links) {
                    this.outputs[0].links.forEach(function(linkId) {
                        let link = this.graph.links[linkId];
                        if (link) {
                            let targetNode = this.graph.getNodeById(link.target_id);
                            if (targetNode && typeof targetNode.onConnectedCinChange === "function") {
                                targetNode.onConnectedCinChange(link.target_slot, isCinActive);
                            }
                        }
                    }.bind(this));
                }
                
                this.setDirtyCanvas(true, true);
            }
        };
    };
}

LiteGraph.registerNodeType("Компоненты C++/Данные/Целое (short)", createDataTypeNode("short", "0"));
LiteGraph.registerNodeType("Компоненты C++/Данные/Длинное целое (long)", createDataTypeNode("long", "0"));
LiteGraph.registerNodeType("Компоненты C++/Данные/Символ (char)", createDataTypeNode("char", "'a'"));
LiteGraph.registerNodeType("Компоненты C++/Данные/Логическое (bool)", createDataTypeNode("bool", "true"));
LiteGraph.registerNodeType("Компоненты C++/Данные/Дробное (float)", createDataTypeNode("float", "0.0f"));
LiteGraph.registerNodeType("Компоненты C++/Данные/Дробное (double)", createDataTypeNode("double", "0.0"));
LiteGraph.registerNodeType("Компоненты C++/Переменные и Типы/Целое число (int)", createDataTypeNode("int", "0"));
LiteGraph.registerNodeType("Компоненты C++/Переменные и Типы/Текст (string)", createDataTypeNode("str", "'Привет, мир!'"));

function CppOutput() {
    this.addInput("Данные", ""); 
    this.title = "Вывод в консоль (cout)";
    this.desc = "Выводит текст или числа на экран";
    this.color = "#4d2929"; 
}
LiteGraph.registerNodeType("Компоненты C++/Ввод и Вывод/Печать (cout)", CppOutput);

function CppAdd() {
    this.addInput("А", "number");
    this.addInput("B", "number");
    this.addOutput("A + B", "number");
    this.title = "Сложение (+)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Сложение (+)", CppAdd);

function Cppmulti() {
    this.addInput("А", "number");
    this.addInput("B", "number");
    this.addOutput("A * B", "number");
    this.title = "Умножение (*)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Умножение (*)", Cppmulti);

function Cppdiv() {
    this.addInput("А", "number");
    this.addInput("B", "number");
    this.addOutput("A / B", "number");
    this.title = "Деление (/)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Деление ()", Cppdiv);

function Cppsub() {
    this.addInput("А", "number");
    this.addInput("B", "number");
    this.addOutput("A - B", "number");
    this.title = "Вычитание (-)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Вычитание (-)", Cppsub);

function Cpprem() {
    this.addInput("А", "number");
    this.addInput("B", "number");
    this.addOutput("A % B", "number");
    this.title = "Остаток (%)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Остаток (%)", Cpprem);

function CppSin() {
    this.addInput("Радианы", "number");
    this.addOutput("sin(x)", "number");
    this.title = "Синус (sin)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Синус (sin)", CppSin);

function CppCos() {
    this.addInput("Радианы", "number");
    this.addOutput("cos(x)", "number");
    this.title = "Косинус (cos)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Косинус (cos)", CppCos);

function CppTan() {
    this.addInput("Радианы", "number");
    this.addOutput("tan(x)", "number");
    this.title = "Тангенс (tan)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Тангенс (tan)", CppTan);

function CppLn() {
    this.addInput("x", "number");
    this.addOutput("ln(x)", "number");
    this.title = "Натур. логарифм (ln)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Натур. логарифм (ln)", CppLn);

function CppLog10() {
    this.addInput("x", "number");
    this.addOutput("log10(x)", "number");
    this.title = "Логарифм (log10)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Десятичный логарифм (log10)", CppLog10);

function CppSqrt() {
    this.addInput("x", "number");
    this.addOutput("sqrt(x)", "number");
    this.title = "Корень (√)";
    this.color = "#29394d"; 
}
LiteGraph.registerNodeType("Компоненты C++/Математические операции/Квадратный корень (sqrt)", CppSqrt);

function CppIf() {
    this.addInput("Условие (bool)", "boolean");
    this.addInput("Если Истина", "");
    this.addInput("Если Ложь", "");
    this.addOutput("Результат", "");
    this.title = "Условие (if / else)";
    this.color = "#4d4229"; 
}
LiteGraph.registerNodeType("Компоненты C++/Управляющие конструкции/Условие (if else)", CppIf);

function CppGreater() {
    this.addInput("Число А", "number");
    this.addInput("Число Б", "number"); 
    this.addOutput("А > Б (bool)", "boolean");
    this.title = "Больше (>)";
    this.color = "#4d4229";
}
LiteGraph.registerNodeType("Компоненты C++/Логические операции/Больше (>)", CppGreater);

function CppLess() {
    this.addInput("Число А", "number");
    this.addInput("Число Б", "number");
    this.addOutput("А < Б (bool)", "boolean");
    this.title = "Меньше (<)";
    this.color = "#4d4229"; 
}
LiteGraph.registerNodeType("Компоненты C++/Логические операции/Меньше (<)", CppLess);

function CppGreaterOrEqual() {
    this.addInput("Число А", "number");
    this.addInput("Число Б", "number");
    this.addOutput("А >= Б (bool)", "boolean");
    this.title = "Больше или равно (>=)";
    this.color = "#4d4229";
}
LiteGraph.registerNodeType("Компоненты C++/Логические операции/Больше или равно (>=)", CppGreaterOrEqual);

function CppLessOrEqual() {
    this.addInput("Число А", "number");
    this.addInput("Число Б", "number");
    this.addOutput("А <= Б (bool)", "boolean");
    this.title = "Меньше или равно (<=)";
    this.color = "#4d4229";
}
LiteGraph.registerNodeType("Компоненты C++/Логические операции/Меньше или равно (<=)", CppLessOrEqual);

function Cppequally(){
    this.addInput("Число А", "number");
    this.addInput("Число Б", "number");
    this.addOutput("А < Б (bool)", "boolean");
    this.title = "Равно (=)";
    this.color = "#4d4229";
}
LiteGraph.registerNodeType("Компоненты C++/Логические операции/Равно (=)", Cppequally);

function CppWhile() {
    this.addInput("Условие (bool)", "boolean");
    this.addInput("Тело цикла (код)", "");
    this.addOutput("Цикл", "");
    this.title = "Цикл (while)";
    this.color = "#29394d";
}
LiteGraph.registerNodeType("Компоненты C++/Управляющие конструкции/Цикл (while)", CppWhile);

function CppFor() {
    this.addInput("Старт (от)", "number");
    this.addInput("Конец (до)", "number");
    this.addInput("Тело цикла", "");
    this.addOutput("Цикл", "");
    this.title = "Цикл (for)";
    this.color = "#29394d";
}
LiteGraph.registerNodeType("Компоненты C++/Управляющие конструкции/Цикл (for)", CppFor);

function CppInputCin() {
    this.title = "Ввод с клавиатуры (cin)";
    this.color = "#4d2929"; 
    this.desc = "Поток ввода данных std::cin";
    // Тип выхода должен совпадать с типом входа на нодах данных ("stream")
    this.addOutput("cin", "stream"); 
}
LiteGraph.registerNodeType("Компоненты C++/Ввод и Вывод/Ввод (cin)", CppInputCin);

// ====================================================================
// БЛОК: ООП И СТРУКТУРЫ
// ====================================================================

// 1. Объявление Структуры (struct)
function StructDefineNode() {
    this.title = "Структура (struct)";
    this.color = "#5c4021"; // Темно-оранжевый/коричневый
    this.properties = { structName: "MyStruct", fields: [] };
    
    this.addWidget("text", "Имя", "MyStruct", function(v) { 
        this.properties.structName = v; 
        this.title = "struct " + v;
    }.bind(this));
    
    this.addWidget("button", "➕ Добавить поле", null, function() {
        let fieldData = prompt("Введите тип и имя поля (например: int age):", "int myField");
        if (fieldData && fieldData.trim() !== "") {
            this.properties.fields.push(fieldData);
            this.addOutput(fieldData, "");
            this.setDirtyCanvas(true, true);
        }
    }.bind(this));

    this.addWidget("button", "➖ Удалить поле", null, function() {
        if (this.properties.fields.length > 0) {
            this.properties.fields.pop();
            this.removeOutput(this.outputs.length - 1);
            this.setDirtyCanvas(true, true);
        }
    }.bind(this));
}
StructDefineNode.title = "Объявление Структуры";
LiteGraph.registerNodeType("Компоненты C++/ООП и Структуры/Структура", StructDefineNode);

// 2. Объявление Класса (class)
function ClassDefineNode() {
    this.title = "Класс (class)";
    this.color = "#4a215c"; // Пурпурный
    this.properties = { className: "MyClass", fields: [] };
    
    this.addWidget("text", "Имя", "MyClass", function(v) { 
        this.properties.className = v; 
        this.title = "class " + v;
    }.bind(this));
    
    this.addWidget("button", "➕ public поле/метод", null, function() {
        let fieldData = prompt("public (например: void sayHi()):", "int id");
        if (fieldData) {
            this.properties.fields.push({ access: "public", decl: fieldData });
            this.addOutput("public: " + fieldData, "");
            this.setDirtyCanvas(true, true);
        }
    }.bind(this));

    this.addWidget("button", "➕ private поле/метод", null, function() {
        let fieldData = prompt("private:", "int secret");
        if (fieldData) {
            this.properties.fields.push({ access: "private", decl: fieldData });
            this.addOutput("private: " + fieldData, "");
            this.setDirtyCanvas(true, true);
        }
    }.bind(this));
}
ClassDefineNode.title = "Объявление Класса";
LiteGraph.registerNodeType("Компоненты C++/ООП и Структуры/Класс", ClassDefineNode);

// 3. Создание объекта (экземпляра)
function ObjectCreateNode() {
    this.title = "Создать объект";
    this.color = "#2b5c43"; // Темно-зеленый
    this.properties = { typeName: "MyStruct", objName: "obj1" };
    
    this.addWidget("text", "Тип (Класс/Struct)", "MyStruct", function(v) { this.properties.typeName = v; }.bind(this));
    this.addWidget("text", "Имя переменной", "obj1", function(v) { this.properties.objName = v; }.bind(this));
    
    this.addOutput("Объект", "object");
}
ObjectCreateNode.title = "Создание объекта";
LiteGraph.registerNodeType("Компоненты C++/ООП и Структуры/Создать объект", ObjectCreateNode);

// 4. Получить поле объекта (Getter)
function GetFieldNode() {
    // Вход для объекта (можно оставить пустым или "object", чтобы принимал всё)
    this.addInput("Объект", "object"); 
    
    // Выходное значение. По умолчанию ставим "int"
    this.addOutput("Значение", "int"); 
    
    this.properties = { 
        fieldName: "health", 
        fieldType: "int" 
    };
    
    // Виджет для ввода имени поля
    this.addWidget("text", "Имя поля", "health", function(v) {
        this.properties.fieldName = v;
    }.bind(this));
    
    // КРИТИЧЕСКОЕ ИСПРАВЛЕНИЕ: выпадающий список типов
    this.addWidget("combo", "Тип поля", "int", function(v) {
        this.properties.fieldType = v;
        
        // Меняем тип самого порта LiteGraph прямо во время работы!
        if (this.outputs && this.outputs[0]) {
            this.outputs[0].type = v; 
            
            // Если типы не совпали, LiteGraph автоматически разорвет 
            // старые неподходящие связи, защищая от ошибок компиляции
            this.disconnectOutput(0); 
        }
    }.bind(this), { values: ["int", "float", "char", "string", "bool"] });
}

GetFieldNode.title = "Получить поле";
// Регистрируем в твоей категории компонентов
LiteGraph.registerNodeType("Компоненты C++/Объекты/Получить поле", GetFieldNode);

// 5. Задать поле объекта (Setter)
function SetFieldNode() {
    this.title = "Задать поле";
    this.color = "#5c5721";
    this.properties = { fieldName: "myField" };
    
    this.addInput("Объект", "object");
    this.addInput("Новое значение", ""); // Любой тип
    
    this.addWidget("text", "Имя поля", "myField", function(v) { this.properties.fieldName = v; }.bind(this));
    
    this.addOutput("Объект", "object"); // Выход объекта для цепочки
}
SetFieldNode.title = "Задать поле";
LiteGraph.registerNodeType("Компоненты C++/ООП и Структуры/Задать поле", SetFieldNode);

// 6. Вызов метода объекта
function CallMethodNode() {
    this.title = "Вызов метода";
    this.color = "#5c2a21";
    this.properties = { methodName: "doSomething", returnType: "void", argTypes: [] };
    
    this.addInput("Объект", "object");
    
    this.addWidget("text", "Метод()", "doSomething", function(v) { this.properties.methodName = v; }.bind(this));
    this.addWidget("combo", "Тип возврата", "void", function(v) { 
        this.properties.returnType = v;
        if (v === "void") {
            if (this.outputs.length > 1) this.removeOutput(1);
        } else {
            if (this.outputs.length < 2) {
                this.addOutput("Результат", v);
            } else {
                this.outputs[1].type = v;
            }
        }
    }.bind(this), { values: ["void", "int", "float", "double", "string", "char", "bool"] });
    
    // ИСПРАВЛЕНИЕ 2: Запрашиваем имя и тип аргумента
    this.addWidget("button", "➕ Аргумент", null, function() {
        let argData = prompt("Введите ТИП и ИМЯ аргумента (через пробел, например: int damage):", "int damage");
        if (argData) {
            let parts = argData.trim().split(" ");
            let type = parts[0]; // Берем первое слово (int, float и тд)
            let portType = (type === "str" || type === "string") ? "string" : type;
            
            this.properties.argTypes.push(type);
            this.addInput(argData, portType);
            this.setDirtyCanvas(true, true);
        }
    }.bind(this));

    // ИСПРАВЛЕНИЕ 4: Строгий контроль типов при подключении проводов к аргументам
    this.onConnectInput = function(slot, type, output, origin_node, origin_slot) {
        if (slot === 0) return true; // Порт "Объект" пропускаем
        
        let expectedType = this.properties.argTypes[slot - 1]; // -1 так как 0 это Объект
        if (expectedType === "str") expectedType = "string";
        
        let sourceCppType = origin_node.properties ? origin_node.properties.cppType : null;
        if (sourceCppType === "str") sourceCppType = "string";
        
        // Запрещаем соединение, если тип ноды не совпадает с ожидаемым типом аргумента
        if (sourceCppType && expectedType && sourceCppType !== expectedType) {
            return false; 
        }
        return true;
    };

    this.addOutput("Объект", "object"); 
}
CallMethodNode.title = "Вызов метода";
LiteGraph.registerNodeType("Компоненты C++/ООП и Структуры/Вызов метода", CallMethodNode);

// 7. Реализация метода (Его код)
function MethodBodyNode() {
    this.title = "Тело метода (Реализация)";
    this.color = "#4a215c"; 
    this.properties = { className: "MyClass", methodName: "doSomething", returnType: "void", args: "int damage" };
    
    this.addWidget("text", "Имя Класса", "MyClass", function(v) { this.properties.className = v; }.bind(this));
    this.addWidget("text", "Имя Метода", "doSomething", function(v) { this.properties.methodName = v; }.bind(this));
    this.addWidget("text", "Аргументы (в скобках)", "int damage", function(v) { this.properties.args = v; }.bind(this));
    this.addWidget("combo", "Тип возврата", "void", function(v) { this.properties.returnType = v; }.bind(this), { values: ["void", "int", "float", "double", "string", "bool"] });

    this.addInput("Логика (код)", ""); 
}
MethodBodyNode.title = "Тело метода";
LiteGraph.registerNodeType("Компоненты C++/ООП и Структуры/Тело метода", MethodBodyNode);

// ====================================================================
// СЛОЖНЫЕ СТРУКТУРЫ ДАННЫХ (КОЛЛЕКЦИИ)
// ====================================================================

function createCollectionNode(name, hasType) {
    return function() {
        this.title = name;
        this.color = "#2a4d46"; 
        
        this.properties = { 
            cppType: "int",
            elementCount: 4,
            isDynamicCin: false 
        };

        if (hasType) {
            this.addWidget("combo", "Тип данных", "int", function(v) { 
                this.properties.cppType = v; 
                
                if (this.inputs && this.inputs.length > 1) {
                    for (let i = 1; i < this.inputs.length; i++) {
                        let link_id = this.inputs[i].link;
                        if (link_id !== null && link_id !== undefined) {
                            let link = this.graph ? this.graph.links[link_id] : null;
                            if (link) {
                                let source_node = this.graph.getNodeById(link.origin_id);
                                let sourceCppType = source_node && source_node.properties ? source_node.properties.cppType : null;
                                if (sourceCppType === "str") sourceCppType = "string";
                                let currentExpected = v === "str" ? "string" : v;
                                
                                if (sourceCppType && sourceCppType !== currentExpected) {
                                    this.disconnectInput(i);
                                }
                            }
                        }
                    }
                }
                this.setDirtyCanvas(true, true);
            }.bind(this), { values: ["int", "float", "double", "string", "char", "bool"] });
        }
        
        this.addInput("Кол-во (int)", "number");

        this.updatePorts = function() {
            let count = this.properties.isDynamicCin ? 0 : this.properties.elementCount;
            let currentElementInputs = this.inputs ? this.inputs.length - 1 : 0;
            
            if (count > currentElementInputs) {
                for (let i = currentElementInputs; i < count; i++) {
                    this.addInput("Элемент " + i, "");
                }
            } 
            else if (count < currentElementInputs) {
                // Удаляем слоты с конца, чтобы индексы не смещались
                for (let i = currentElementInputs; i > count; i--) {
                    this.removeInput(i);
                }
            }
            this.setDirtyCanvas(true, true);
        };

        this.onConnectInput = function(slot, type, output, target_node, target_slot) {
            if (slot === 0) {
                if (target_node.type && target_node.type.includes("Ввод (cin)")) return true;
                let sourceCppType = target_node.properties ? target_node.properties.cppType : null;
                if (sourceCppType && sourceCppType !== "int" && sourceCppType !== "short" && sourceCppType !== "long") {
                    return false; 
                }
                return true;
            }

            let expectedType = this.properties.cppType;
            let sourceCppType = target_node.properties ? target_node.properties.cppType : null;
            if (sourceCppType === "str") sourceCppType = "string";
            let currentExpected = expectedType === "str" ? "string" : expectedType;

            if (sourceCppType && sourceCppType !== currentExpected) {
                return false; 
            }
            return true;
        };

        // Отслеживание физического подключения ПРОВОДА к слоту размера
        this.onConnectionsChange = function(type, index, connected, link_info) {
            if (type === LiteGraph.INPUT && index === 0) {
                if (connected) {
                    let originNode = this.graph ? this.graph.getNodeById(link_info.origin_id) : null;
                    if (originNode) {
                        // НОВОЕ: Проверяем не только тип ноды, но и то, заражена ли она cin-ом
                        if ((originNode.type && originNode.type.includes("Ввод (cin)")) || 
                            (originNode.properties && originNode.properties.isUsingCin)) {
                            this.properties.isDynamicCin = true;
                        } else {
                            this.properties.isDynamicCin = false;
                            let val = originNode.properties ? originNode.properties.value : 0;
                            this.properties.elementCount = Math.max(0, parseInt(val) || 0);
                        }
                    }
                } else {
                    this.properties.isDynamicCin = false;
                    this.properties.elementCount = 4; 
                }
                this.updatePorts();
            }
        };

        // НОВОЕ: Ловим сигнал от ноды int, когда к ней подключают/отключают cin
        this.onConnectedCinChange = function(slot, isCin) {
            if (slot === 0) {
                this.properties.isDynamicCin = isCin;
                if (!isCin) {
                    // Если cin отключили, возвращаем количество слотов из значения ноды int
                    let originNode = this.getInputNode(0);
                    let val = originNode && originNode.properties ? originNode.properties.value : 4;
                    this.properties.elementCount = Math.max(0, parseInt(val) || 0);
                }
                this.updatePorts();
            }
        };

        this.onConnectedValueChange = function(slot, value) {
            if (slot === 0 && !this.properties.isDynamicCin) {
                let count = Math.max(0, parseInt(value) || 0);
                if (this.properties.elementCount !== count) {
                    this.properties.elementCount = count;
                    this.updatePorts();
                }
            }
        };

        this.addWidget("button", "➕ Добавить слот", null, function() {
            if (this.properties.isDynamicCin) return;
            this.properties.elementCount++;
            this.updatePorts();
        }.bind(this));

        this.addWidget("button", "➖ Убрать слот", null, function() {
            if (this.properties.isDynamicCin) return;
            if (this.properties.elementCount > 0) {
                this.properties.elementCount--;
                this.updatePorts();
            }
        }.bind(this));

        this.addOutput("Collection", "");
        this.updatePorts();
    };
}

LiteGraph.registerNodeType("Компоненты C++/Коллекции/Вектор (std::vector)", createCollectionNode("Вектор (vector)", true));
LiteGraph.registerNodeType("Компоненты C++/Коллекции/Массив (std::array)", createCollectionNode("Массив (array)", true));
LiteGraph.registerNodeType("Компоненты C++/Коллекции/Список (std::list)", createCollectionNode("Список (list)", true));
LiteGraph.registerNodeType("Компоненты C++/Коллекции/Множество (std::set)", createCollectionNode("Множество (set)", true));

function CppTuple() {
    this.title = "Кортеж (tuple)";
    this.color = "#2a4d46";
    this.desc = "Может хранить элементы РАЗНЫХ типов";
    this.addInput("Элемент 0", "");
    this.addInput("Элемент 1", "");
    this.addInput("Элемент 2", "");
    this.addOutput("Кортеж", "");
}
LiteGraph.registerNodeType("Компоненты C++/Коллекции/Кортеж (tuple)", CppTuple);

// Ноды для взаимодействия с коллекциями
function CppGetElement() {
    this.title = "Получить по индексу [i]";
    this.color = "#4d3d29";
    this.addInput("Коллекция", "");
    this.addInput("Индекс", "number");
    this.addOutput("Значение", "");
}
LiteGraph.registerNodeType("Компоненты C++/Коллекции/Получить элемент", CppGetElement);

function CppSize() {
    this.title = "Размер (.size())";
    this.color = "#4d3d29";
    this.addInput("Коллекция", "");
    this.addOutput("Кол-во элементов", "number");
}
LiteGraph.registerNodeType("Компоненты C++/Коллекции/Узнать размер", CppSize);

// ====================================================================
// СЦЕНА ПО УМОЛЧАНИЮ
// ====================================================================
var node_int1 = LiteGraph.createNode("Компоненты C++/Переменные и Типы/Целое число (int)");
node_int1.pos = [100, 100];
graph.add(node_int1);

var node_int2 = LiteGraph.createNode("Компоненты C++/Переменные и Типы/Целое число (int)");
node_int2.pos = [100, 250];
node_int2.properties.value = 5;
node_int2.widgets[0].value = 5;
graph.add(node_int2);

var node_add = LiteGraph.createNode("Компоненты C++/Математические операции/Сложение (+)");
node_add.pos = [400, 150];
graph.add(node_add);

var node_out = LiteGraph.createNode("Компоненты C++/Ввод и Вывод/Печать (cout)");
node_out.pos = [700, 150];
graph.add(node_out);

node_int1.connect(0, node_add, 0);
node_int2.connect(0, node_add, 1);
node_add.connect(0, node_out, 0);

graph.start();

// ====================================================================
// ИНТЕРФЕЙС И ГЕНЕРАТОР КОДА C++
// ====================================================================

function parseNodeToCpp(node) {
    if (!node) return "";

    // 1. ВИРТУАЛЬНЫЙ ПРОКСИ: Передает скомпилированный код из основной среды во внутреннюю
    if (node.type === "ProxyNode") {
        return node.code;
    }

    // 2. ОБРАБОТКА КАСТОМНЫХ ФУНКЦИЙ
    if (node.type && node.type.startsWith("Компоненты C++/Кастомные функции/")) {
        let inputPorts = node.properties.inputPorts || [];
        let outputPorts = node.properties.outputPorts || [];
        if (!node.properties.graphData) return "0";
        
        // Разворачиваем сохраненную структуру во временный граф, чтобы использовать методы LiteGraph
        let tempGraph = new LGraph();
        tempGraph.configure(JSON.parse(node.properties.graphData));
        
        // Связываем то, что подключено СНАРУЖИ, со свободными портами ВНУТРИ функции
        inputPorts.forEach((p, i) => {
            let externalInputNode = node.getInputNode(i);
            // Рекурсивно компилируем ноду, подключенную к i-му входу кастомной функции
            let externalCode = externalInputNode ? parseNodeToCpp(externalInputNode) : "0";
            
            let targetInternalNode = tempGraph.getNodeById(p.internalNodeId);
            if (targetInternalNode) {
                // Подменяем метод getInputNode у внутренней ноды, чтобы она забирала выражение из ProxyNode
                if (!targetInternalNode._mockedInputs) {
                    targetInternalNode._mockedInputs = {};
                    targetInternalNode._originalGetInputNode = targetInternalNode.getInputNode;
                    targetInternalNode.getInputNode = function(slot) {
                        if (this._mockedInputs && this._mockedInputs[slot]) {
                            return this._mockedInputs[slot];
                        }
                        return this._originalGetInputNode ? this._originalGetInputNode.call(this, slot) : null;
                    };
                }
                targetInternalNode._mockedInputs[p.internalPortIndex] = {
                    type: "ProxyNode",
                    code: externalCode
                };
            }
        });
        
        // Берем первый выходной порт кастомной функции (индекс 0)
        let outPort = outputPorts[0];
        if (!outPort) return "0";
        
        let internalOutputNode = tempGraph.getNodeById(outPort.internalNodeId);
        if (!internalOutputNode) return "0";
        
        // Запускаем компиляцию внутренней цепочки (в твоем случае — ноды сложения)
        return parseNodeToCpp(internalOutputNode);
    }

    // 1. МАГИЯ ЗДЕСЬ: Если к любой переменной подключен cin, просто отдаем имя этого cin!
    if (node.properties && node.properties.isUsingCin && node.properties.cinNodeId) {
        return "input_" + node.properties.cinNodeId;
    }

    // 2. Обработка базового INT (если cin НЕ подключен)
    if (node.type === "Компоненты C++/Переменные и Типы/Целое число (int)") {
        return node.properties.value.toString();
    }
    
    // 3. Обработка текстовых констант STRING (если cin НЕ подключен)
    if (node.type === "Компоненты C++/Переменные и Типы/Текст (string)") {
        let val = node.widgets && node.widgets[0] ? node.widgets[0].value : (node.properties.value || "");
        return '"' + val + '"';
    }
    
    // 4. Категория "Данные" (short, float, double, char, long, bool)
    if (node.type && node.type.indexOf("Компоненты C++/Данные/") === 0) {
        let val = node.widgets && node.widgets[0] ? node.widgets[0].value : (node.properties.value || "0");
        if (node.properties.cppType === "char") {
            if (!val.startsWith("'")) val = `'${val}'`;
        }
        return val;
    }
    if (node.type === "Компоненты C++/Математические операции/Сложение (+)") {
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        return `(${valA} + ${valB})`;
    }
    if (node.type === "Компоненты C++/Математические операции/Вычитание (-)") {
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        return `(${valA} - ${valB})`;
    }
    if (node.type === "Компоненты C++/Математические операции/Умножение (*)") {
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        return `(${valA} * ${valB})`;
    }
    if (node.type === "Компоненты C++/Математические операции/Деление ()") {
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        if(valB !== "0" && valB !== 0){
            return `(${valA} / ${valB})`;
        } else {
            return "-1"; // ИСПРАВЛЕНИЕ 2: Возвращаем строку, чтобы не крашить logicCode.trim()
        }      
    }
    if (node.type === "Компоненты C++/Математические операции/Остаток (%)") {
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        if(valB !== "0" && valB !== 0){
            return `(${valA} % ${valB})`;
        } else {
            return "-1"; // ИСПРАВЛЕНИЕ 2: Возвращаем строку
        }
    }
    if (node.type === "Компоненты C++/Математические операции/Синус (sin)") {
        let inputX = node.getInputNode(0);
        let valX = inputX ? parseNodeToCpp(inputX) : "0";
        return `sin(${valX})`;
    }
    if (node.type === "Компоненты C++/Математические операции/Косинус (cos)") {
        let inputX = node.getInputNode(0);
        let valX = inputX ? parseNodeToCpp(inputX) : "0";
        return `cos(${valX})`;
    }
    if (node.type === "Компоненты C++/Математические операции/Тангенс (tan)") {
        let inputX = node.getInputNode(0);
        let valX = inputX ? parseNodeToCpp(inputX) : "0";
        return `tan(${valX})`;
    }
    if (node.type === "Компоненты C++/Математические операции/Натур. логарифм (ln)") {
        let inputX = node.getInputNode(0);
        let valX = inputX ? parseNodeToCpp(inputX) : "1"; 
        return `log(${valX})`; 
    }
    if (node.type === "Компоненты C++/Математические операции/Десятичный логарифм (log10)") {
        let inputX = node.getInputNode(0);
        let valX = inputX ? parseNodeToCpp(inputX) : "1";
        return `log10(${valX})`;
    }
    if (node.type === "Компоненты C++/Математические операции/Квадратный корень (sqrt)") {
        let inputX = node.getInputNode(0);
        let valX = inputX ? parseNodeToCpp(inputX) : "0";
        return `sqrt(${valX})`;
    }
    if (node.type === "Компоненты C++/Управляющие конструкции/Условие (if else)") {
        let cond = node.getInputNode(0) ? parseNodeToCpp(node.getInputNode(0)) : "true";
        let trueVal = node.getInputNode(1) ? parseNodeToCpp(node.getInputNode(1)) : "0";
        let falseVal = node.getInputNode(2) ? parseNodeToCpp(node.getInputNode(2)) : "0";
        return `(${cond} ? ${trueVal} : ${falseVal})`;
    }
    if (node.type === "Компоненты C++/Логические операции/Больше (>)") {
        let inputA = node.getInputNode(0); 
        let inputB = node.getInputNode(1); 
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        return `(${valA} > ${valB})`;
    }
    if (node.type === "Компоненты C++/Логические операции/Меньше (<)") {
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        return `(${valA} < ${valB})`; 
    }
    if (node.type === "Компоненты C++/Логические операции/Больше или равно (>=)") {
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        return `(${valA} >= ${valB})`;
    }
    if (node.type === "Компоненты C++/Логические операции/Меньше или равно (<=)") {
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        return `(${valA} <= ${valB})`;
    }
    if (node.type==="Компоненты C++/Логические операции/Равно (=)"){
        let inputA = node.getInputNode(0);
        let inputB = node.getInputNode(1);
        let valA = inputA ? parseNodeToCpp(inputA) : "0";
        let valB = inputB ? parseNodeToCpp(inputB) : "0";
        return `(${valA} == ${valB})`;
    }
    if (node.type === "Компоненты C++/Управляющие конструкции/Цикл (while)") {
        let condNode = node.getInputNode(0); 
        let bodyNode = node.getInputNode(1); 
        let condition = condNode ? parseNodeToCpp(condNode) : "true";
        let body = bodyNode ? parseNodeToCpp(bodyNode) : "// пустой цикл";
        return `while (${condition}) {\n        ${body};\n    }`;
    }
    if (node.type === "Компоненты C++/Управляющие конструкции/Цикл (for)") {
        let startNode = node.getInputNode(0);
        let endNode = node.getInputNode(1);
        let bodyNode = node.getInputNode(2);
        let startVal = startNode ? parseNodeToCpp(startNode) : "0";
        let endVal = endNode ? parseNodeToCpp(endNode) : "10";
        let body = bodyNode ? parseNodeToCpp(bodyNode) : "// пустой цикл";
        return `for (int i = ${startVal}; i < ${endVal}; i++) {\n        ${body};\n    }`;
    }
    if (node.type === "Компоненты C++/Ввод и Вывод/Ввод (cin)") {
        return "input_" + node.id;
    }
    // (внутри функции parseNodeToCpp добавь это)
    if (node.type.includes("Создать объект")) {
        return node.properties.objName;
    }
    if (node.type.includes("Задать поле")) {
        let objName = node.getInputNode(0) ? parseNodeToCpp(node.getInputNode(0)) : "obj";
        let val = node.getInputNode(1) ? parseNodeToCpp(node.getInputNode(1)) : "0";
        return `${objName}.${node.properties.fieldName} = ${val}`;
    }
    if (node.type.includes("Получить поле")) {
        let objName = node.getInputNode(0) ? parseNodeToCpp(node.getInputNode(0)) : "obj";
        return `${objName}.${node.properties.fieldName}`;
    }
    if (node.type.includes("Вызов метода")) {
        let objName = node.getInputNode(0) ? parseNodeToCpp(node.getInputNode(0)) : "obj";
        let args = [];
        for(let i = 1; i < node.inputs.length; i++) { 
            let n = node.getInputNode(i);
            args.push(n ? parseNodeToCpp(n) : "0");
        }
        return `${objName}.${node.properties.methodName}(${args.join(", ")})`;
    }

    // ==========================================
    // ГЕНЕРАЦИЯ C++ КОДА ДЛЯ КОЛЛЕКЦИЙ
    // ==========================================
    if (node.type && node.type.indexOf("Компоненты C++/Коллекции/") === 0) {
        
        // 1. Извлечение элемента: vector[1]
        if (node.type.includes("Получить элемент")) {
            let coll = node.getInputNode(0) ? parseNodeToCpp(node.getInputNode(0)) : 'vector_name';
            let idx = node.getInputNode(1) ? parseNodeToCpp(node.getInputNode(1)) : '0';
            return `${coll}[${idx}]`;
        }
        
        // 2. Размер: vector.size()
        if (node.type.includes("Узнать размер")) {
            let coll = node.getInputNode(0) ? parseNodeToCpp(node.getInputNode(0)) : 'vector_name';
            return `${coll}.size()`;
        }
        
        // 3. Кортеж (может содержать разные типы, поэтому std::make_tuple)
        if (node.type.includes("Кортеж")) {
            let elements = [];
            for(let i = 0; i < 3; i++) {
                let n = node.getInputNode(i);
                if (n) elements.push(parseNodeToCpp(n));
            }
            if (elements.length === 0) return "std::make_tuple()";
            return `std::make_tuple(${elements.join(", ")})`;
        }

        // 4. Однотипные коллекции (vector, array, list, set)
        l// ... (предыдущий код в parseNodeToCpp) ...

        // 4. Однотипные коллекции (vector, array, list, set)
        // 4. Однотипные коллекции (vector, array, list, set)
        let cppType = node.properties.cppType || "int";
        if (cppType === "str") cppType = "string"; 

        // Проверяем, подключен ли cin к размеру
        let sizeNode = node.getInputNode(0);
        let isCinSize = sizeNode && sizeNode.type && sizeNode.type.includes("Ввод (cin)");
        
        if (isCinSize) {
            let sizeCode = "input_" + sizeNode.id;
            if (node.type.includes("Вектор")) return `std::vector<${cppType}>(${sizeCode})`;
            if (node.type.includes("Список")) return `std::list<${cppType}>(${sizeCode})`;
            if (node.type.includes("Множество")) return `std::set<${cppType}>()`;
            if (node.type.includes("Массив")) {
                // Предупреждение для std::array, так как он требует размер константой времени компиляции
                return `std::vector<${cppType}>(${sizeCode}) /* Преобразовано в vector: std::array требует константный размер */`;
            }
        }

        // Если cin не подключен, собираем элементы из визуальных слотов графа
        let elements = [];
        let totalInputs = node.inputs ? node.inputs.length : 1; 
        
        for(let i = 1; i < totalInputs; i++) {
            let n = node.getInputNode(i);
            if(n) {
                elements.push(parseNodeToCpp(n));
            } else {
                elements.push(cppType === "string" ? '""' : "0");
            }
        }
        let elementsStr = elements.join(", ");

        if (node.type.includes("Вектор")) {
            return `std::vector<${cppType}>{${elementsStr}}`;
        }
        if (node.type.includes("Список")) {
            return `std::list<${cppType}>{${elementsStr}}`;
        }
        if (node.type.includes("Множество")) {
            return `std::set<${cppType}>{${elementsStr}}`;
        }
        if (node.type.includes("Массив")) {
            let size = elements.length === 0 ? 1 : elements.length; 
            return `std::array<${cppType}, ${size}>{${elementsStr}}`;
        }
    }
    
    return "";
}

function generateCPP() {
    let cppCode = "#include <iostream>\n#include <cmath>\n#include <string>\n#include <vector>\n#include <array>\n#include <list>\n#include <set>\n#include <tuple>\n\nusing namespace std;\n\n";
    
    // ==========================================
    // 1. ГЕНЕРАЦИЯ ООП (СТРУКТУРЫ И КЛАССЫ)
    // ==========================================
    let structNodes = graph.findNodesByType("Компоненты C++/ООП и Структуры/Структура") || [];
    structNodes.forEach(n => {
        cppCode += `struct ${n.properties.structName} {\n`;
        n.properties.fields.forEach(f => { cppCode += `    ${f};\n`; });
        cppCode += `};\n\n`;
    });

    let classNodes = graph.findNodesByType("Компоненты C++/ООП и Структуры/Класс") || [];
    classNodes.forEach(n => {
        cppCode += `class ${n.properties.className} {\n`;
        let pub = n.properties.fields.filter(f => f.access === "public");
        let priv = n.properties.fields.filter(f => f.access === "private");
        
        if (priv.length > 0) {
            cppCode += `private:\n`;
            priv.forEach(f => cppCode += `    ${f.decl};\n`);
        }
        if (pub.length > 0) {
            cppCode += `public:\n`;
            pub.forEach(f => cppCode += `    ${f.decl};\n`);
        }
        cppCode += `};\n\n`;
    });

    let methodBodyNodes = graph.findNodesByType("Компоненты C++/ООП и Структуры/Тело метода") || [];
    methodBodyNodes.forEach(n => {
        let logicCode = n.getInputNode(0) ? parseNodeToCpp(n.getInputNode(0)) : "";
        cppCode += `${n.properties.returnType} ${n.properties.className}::${n.properties.methodName}(${n.properties.args}) {\n`;
        if (logicCode && logicCode !== "0") {
            cppCode += `    ${logicCode};\n`;
        }
        cppCode += `}\n\n`;
    });

    // ==========================================
    // 2. ГЕНЕРАЦИЯ MAIN()
    // ==========================================
    cppCode += "int main() {\n";
    
    let allCinNodes = graph.findNodesByType("Компоненты C++/Ввод и Вывод/Ввод (cin)") || [];
    let cinNodes = allCinNodes.filter(node => node.outputs && node.outputs[0] && node.outputs[0].links && node.outputs[0].links.length > 0);
    
    if (cinNodes.length > 0) {
        cinNodes.forEach(node => {
            let varName = "input_" + node.id;
            let cppType = "double"; 
            let linkId = node.outputs[0].links[0];
            let link = graph.links[linkId];
            if (link) {
                let targetNode = graph.getNodeById(link.target_id);
                if (targetNode && targetNode.properties && targetNode.properties.cppType) {
                    cppType = targetNode.properties.cppType;
                    if (cppType === "str") cppType = "string"; 
                } else if (targetNode && targetNode.type.includes("int")) cppType = "int";
                else if (targetNode && targetNode.type.includes("string")) cppType = "string";
            }
            if (cppType === "string") cppCode += `    ${cppType} ${varName};\n`;
            else if (cppType === "char") cppCode += `    ${cppType} ${varName} = ' ';\n`;
            else cppCode += `    ${cppType} ${varName} = 0;\n`;
        });
        cppCode += "\n";

        cinNodes.forEach(node => {
            let varName = "input_" + node.id;
            cppCode += `    cout << "Введите значение: ";\n`;
            cppCode += `    cin >> ${varName};\n`;
        });
        cppCode += "\n"; 
    }

    // Инициализация объектов ООП
    let objCreateNodes = graph.findNodesByType("Компоненты C++/ООП и Структуры/Создать объект") || [];
    objCreateNodes.forEach(n => {
        cppCode += `    ${n.properties.typeName} ${n.properties.objName};\n`;
    });
    if (objCreateNodes.length > 0) cppCode += "\n";

    // Находим "самостоятельные" действия (Вызов метода, Задать поле), которые никуда не выводятся, но должны выполниться
    let actionNodes = graph._nodes.filter(n => n.type.includes("Задать поле") || n.type.includes("Вызов метода"));
    let standaloneActions = actionNodes.filter(n => {
        let outPort = n.outputs ? n.outputs.find(o => o.name === "Объект" || o.name === "Результат") : null;
        return !outPort || !outPort.links || outPort.links.length === 0;
    });

    // Выполняем их по порядку (сверху вниз по экрану)
    standaloneActions.sort((a, b) => (a.pos[1] - b.pos[1]));
    standaloneActions.forEach(n => {
        let actionCode = parseNodeToCpp(n);
        if (actionCode) cppCode += `    ${actionCode};\n`;
    });

    let outputNodes = graph.findNodesByType("Компоненты C++/Ввод и Вывод/Печать (cout)") || [];
    if (outputNodes.length > 0) {
        cppCode += "\n";
        outputNodes.forEach(outNode => {
            let connectedNode = outNode.getInputNode(0);
            if (connectedNode) {
                let logicCode = parseNodeToCpp(connectedNode);
                if (logicCode && String(logicCode).trim() !== "") {
                    if (String(logicCode).trim().endsWith("}")) {
                        cppCode += String(logicCode).split('\n').map(line => "    " + line).join('\n') + "\n";
                    } else {
                        cppCode += `    cout << ${logicCode} << endl;\n`;
                    }
                }
            } else {
                cppCode += `    cout << "В Вывод ничего не подключено" << endl;\n`;
            }
        });
    }

    cppCode += "\n    return 0;\n}";
    document.getElementById("code-output").innerText = cppCode;
}

// ====================================================================
// СИСТЕМА БЫСТРОГО ПОИСКА И СОЗДАНИЯ НОД ПО НАЖАТИЮ "P"
// ====================================================================
var searchBoxCanvasCoords = [0, 0];
var lastMouseClientX = 0;
var lastMouseClientY = 0;

document.addEventListener("mousemove", function(event) {
    lastMouseClientX = event.clientX;
    lastMouseClientY = event.clientY;
    if (canvas) {
        searchBoxCanvasCoords = canvas.convertEventToCanvasOffset(event);
    }
});

// ====================================================================
// СИСТЕМА БЫСТРОГО ПОИСКА И СОЗДАНИЯ НОД ПО НАЖАТИЮ "P"
// ====================================================================
document.addEventListener("keydown", function(event) {
    var searchInput = document.getElementById("custom-search-box");
    if (!searchInput) return;

    // ИСПРАВЛЕНИЕ 3: Если мы печатаем внутри любого поля ввода на странице (или виджета LiteGraph) - игнорируем нажатие!
    if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) {
        return;
    }

    var key = event.key.toLowerCase();
    if (key === 'p' || key === 'з') {
        event.preventDefault(); 
        event.stopPropagation();

        searchInput.style.left = lastMouseClientX + "px";
        searchInput.style.top = lastMouseClientY + "px";
        searchInput.style.display = "block";
        searchInput.value = ""; 
        searchInput.focus();    
    }
});

document.getElementById("custom-search-box").addEventListener("keydown", function(e) {
    if (e.key === "Escape") {
        this.style.display = "none";
        canvas.focus();
    }

    if (e.key === "Enter") {
        var query = this.value.toLowerCase().trim();
        if (!query) return;

        var foundNodeType = null;

        for (var type in LiteGraph.registered_node_types) {
            if (type.indexOf("Компоненты C++/") === 0) {
                var nodeName = type.split("/").pop().toLowerCase(); 
                var fullPath = type.toLowerCase();                  

                if (nodeName.indexOf(query) !== -1 || fullPath.indexOf(query) !== -1) {
                    foundNodeType = type;
                    break; 
                }
            }
        }

        if (foundNodeType) {
            var node = LiteGraph.createNode(foundNodeType);
            if (node) {
                node.pos = [searchBoxCanvasCoords[0], searchBoxCanvasCoords[1]];
                graph.add(node);
            }
        } else {
            console.log("Нода не найдена по запросу: " + query);
        }

        this.style.display = "none";
        canvas.focus();
    }
});

document.addEventListener("mousedown", function(e) {
    var searchInput = document.getElementById("custom-search-box");
    if (searchInput && e.target !== searchInput) {
        searchInput.style.display = "none";
    }
});

// ====================================================================
// ФУНКЦИЯ ДЛЯ СОЗДАНИЯ ВИЗУАЛЬНЫХ ГРУПП (LGraphGroup)
// ====================================================================
function createNewGroup() {
    var group_name = prompt("Введите название для новой группы:", "Новая группа");
    if (!group_name) return;

    var group = new LiteGraph.LGraphGroup();
    group.title = group_name;
    
    var offset = canvas.ds ? canvas.ds.offset : [0, 0];
    var scale = canvas.ds ? canvas.ds.scale : 1;
    
    var centerX = (-offset[0] + (window.innerWidth / 2) - 200) / scale;
    var centerY = (-offset[1] + (window.innerHeight / 2) - 150) / scale;

    group.pos = [centerX, centerY];
    group.size = [400, 250]; 
    
    graph.add(group);
    canvas.draw(true, true);
}

// ====================================================================
// ИНИЦИАЛИЗАЦИЯ И ЛОГИКА ДЛЯ МИНИ-РЕДАКТОРА ФУНКЦИЙ
// ====================================================================

var funcGraph = null;
var funcCanvas = null;

// Открыть мини-редактор
// Открыть мини-редактор функций
function openFunctionEditor() {
    document.getElementById("function-modal").style.display = "block";
    
    // Инициализируем граф для функций только один раз при первом открытии
    if (!funcGraph) {
        funcGraph = new LGraph();
        funcCanvas = new LGraphCanvas("#function-canvas", funcGraph);
        
        // Включаем контекстное меню (правый клик) именно для холста модалки
        funcCanvas.getMenuOptions = function() {
            return [
                { content: "Добавить ноду C++", has_submenu: true, callback: funcCanvas.processContextMenu }
            ];
        };
        
        // Адаптация размера под контейнер модалки
        var rect = document.querySelector(".modal-body").getBoundingClientRect();
        funcCanvas.resize(rect.width, rect.height);
    } else {
        // Очищаем предыдущую сборку, если открыли заново
        funcGraph.clear();
    }

    // ====================================================================
    // ДИНАМИЧЕСКИЙ ПЕРЕХВАТ ДЛЯ ПОИСКОВОЙ СТРОКИ (КНОПКА "P")
    // Переопределяется КАЖДЫЙ РАЗ при открытии окна, чтобы не терять контекст
    // ====================================================================
    
    // 1. Перехватываем добавление нод: если открыта модалка, шлем в funcGraph
    if (!graph._originalAdd) {
        graph._originalAdd = graph.add;
    }
    graph.add = function(node) {
        if (document.getElementById("function-modal").style.display === "block") {
            funcGraph.add(node);
            return node;
        }
        return graph._originalAdd.call(graph, node);
    };

    // 2. Перехватываем расчет координат мыши для поисковой строки
    if (!canvas._originalConvert) {
        canvas._originalConvert = canvas.convertEventToCanvasOffset;
    }
    canvas.convertEventToCanvasOffset = function(e) {
        if (document.getElementById("function-modal").style.display === "block") {
            // Принудительно считаем координаты относительно холста в модальном окне
            return funcCanvas.convertEventToCanvasOffset(e);
        }
        return canvas._originalConvert.call(canvas, e);
    };

    // 3. Перехватываем фокус canvas после закрытия поисковой строки
    if (!canvas._originalFocus) {
        canvas._originalFocus = canvas.focus;
    }
    canvas.focus = function() {
        if (document.getElementById("function-modal").style.display === "block") {
            if (funcCanvas.canvas && funcCanvas.canvas.focus) {
                funcCanvas.canvas.focus();
            }
            return;
        }
        if (canvas._originalFocus) {
            canvas._originalFocus.apply(canvas, arguments);
        }
    };
}

// Закрыть мини-редактор
function closeFunctionEditor() {
    document.getElementById("function-modal").style.display = "none";
    canvas.focus(); // Возвращаем фокус на главный граф
}

// Сохранение функции и автоматическое создание новой ноды
function saveFunction() {
    var funcName = document.getElementById("function-name-input").value.trim();
    if (!funcName) {
        alert("Введите название функции!");
        return;
    }

    var nodes = funcGraph._nodes;
    if (!nodes || nodes.length === 0) {
        alert("Функция пуста! Добавьте хотя бы несколько нод.");
        return;
    }

    // Сохраняем внутреннюю структуру графа функции в JSON-строку
    var savedGraphData = JSON.stringify(funcGraph.serialize());

    // Вычисляем входы и выходы. Нам нужно найти ВСЕ не соединенные входы и выходы внутренних нод
    var inputPorts = [];
    var outputPorts = [];

    nodes.forEach(node => {
        // Ищем входы, к которым ничего не подключено ВНУТРИ функции
        if (node.inputs) {
            node.inputs.forEach(input => {
                if (input.link === null || input.link === undefined) {
                    inputPorts.push({
                        name: (node.title || node.type) + " -> " + input.name,
                        type: input.type,
                        internalNodeId: node.id,
                        internalPortIndex: node.inputs.indexOf(input)
                    });
                }
            });
        }
        // Ищем выходы, от которых провода никуда не идут ВНУТРИ функции
        if (node.outputs) {
            node.outputs.forEach(output => {
                if (!output.links || output.links.length === 0) {
                    outputPorts.push({
                        name: (node.title || node.type) + " -> " + output.name,
                        type: output.type,
                        internalNodeId: node.id,
                        internalPortIndex: node.outputs.indexOf(output)
                    });
                }
            });
        }
    });

    // Формируем уникальный путь регистрации ноды
    var nodeTypePath = "Компоненты C++/Кастомные функции/" + funcName;

    // Создаем класс для нашей новой динамической ноды
    function CustomFunctionNode() {
        // Добавляем внешние входы на основе обнаруженных свободных портов внутри
        inputPorts.forEach(p => {
            this.addInput(p.name, p.type);
        });

        // Добавляем внешние выходы
        outputPorts.forEach(p => {
            this.addOutput(p.name, p.type);
        });

        this.properties = {
            graphData: savedGraphData, // Храним чертеж внутри ноды
            functionName: funcName,
            inputPorts: inputPorts,   // <-- ДОБАВЬ ЭТУ СТРОКУ: сохраняем порты входов
            outputPorts: outputPorts  // <-- ДОБАВЬ ЭТУ СТРОКУ: сохраняем порты выходов
        };
        
        this.title = funcName;
        this.shape = LiteGraph.BOX_SHAPE;
        this.color = "#4a3b7d"; // Красивый фиолетовый цвет для функций
        this.bgcolor = "#2e2452";
    }

    // Регистрируем новую ноду в LiteGraph!
    LiteGraph.registerNodeType(nodeTypePath, CustomFunctionNode);

    // Добавляем генерацию кода C++ для этой кастомной ноды
    // При компиляции она будет разворачивать свой сохраненный внутренний граф
    if (typeof window.parseNodeToCpp === 'function') {
        // Если у тебя есть парсер отдельных нод, можно привязать генерацию логики сюда
    }

    alert(`Функция "${funcName}" успешно создана! Она добавлена в меню: "Добавить ноду C++" -> "Кастомные функции"`);
    
    // Закрываем окно
    closeFunctionEditor();
}