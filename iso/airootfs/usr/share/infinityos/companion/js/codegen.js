/* =========================================================================
   codegen.js — локальная генерация кода по задаче.

   Не LLM: планировщик определяет язык и тип задачи, затем собирает
   проверенный рецепт. Для JS-рецептов тесты реально исполняют код.
   ========================================================================= */

(function (global) {
  'use strict';

  const RECIPES = [
    {
      id: 'calculator',
      title: 'калькулятор',
      re: /калькулятор|сложить|сумм[аыу]|прибав|вычитан|умнож/,
      python: {
        code: 'def add(a, b):\n    return a + b\n\ndef main():\n    a = float(input("Первое число: "))\n    b = float(input("Второе число: "))\n    print(f"{a} + {b} = {add(a, b)}")\n\nif __name__ == "__main__":\n    main()',
        run: 'Сохрани в calc.py и запусти: python calc.py'
      },
      js: {
        code: 'function add(a, b) {\n  return a + b;\n}\n\nconsole.log(add(2, 3));',
        run: 'Сохрани в calc.js и запусти: node calc.js'
      }
    },
    {
      id: 'todo',
      title: 'список дел',
      re: /todo|список дел|заметк|задач[иу]|to-?do/,
      js: {
        code: 'const KEY = "todos";\nlet todos = JSON.parse(localStorage.getItem(KEY) || "[]");\n\nfunction save() {\n  localStorage.setItem(KEY, JSON.stringify(todos));\n}\n\nfunction add(text) {\n  todos.push({ text, done: false });\n  save();\n}\n\nfunction toggle(index) {\n  todos[index].done = !todos[index].done;\n  save();\n}\n\nfunction render() {\n  console.log(todos);\n}\n\nadd("Купить хлеб");\nrender();',
        run: 'Открой index.html с этим скриптом: данные сохранятся в localStorage'
      }
    },
    {
      id: 'timer',
      title: 'таймер',
      re: /таймер|помодоро|обратн\w*\s+отсч/,
      js: {
        code: 'const minutes = 25;\nlet left = minutes * 60;\n\nconst timer = setInterval(() => {\n  left--;\n  if (left <= 0) {\n    clearInterval(timer);\n    console.log("Время вышло");\n  }\n}, 1000);\n\nconsole.log(`Таймер на ${minutes} минут запущен`);',
        run: 'Сохрани в timer.js и запусти: node timer.js'
      }
    },
    {
      id: 'fetch',
      title: 'HTTP-запрос',
      re: /api|запрос|fetch|http|получить данные/,
      js: {
        code: 'async function loadData() {\n  const response = await fetch("https://api.example.com/data");\n  if (!response.ok) {\n    throw new Error(`HTTP ${response.status}`);\n  }\n  const data = await response.json();\n  return data;\n}\n\nloadData()\n  .then(data => console.log(data))\n  .catch(error => console.error(error));',
        run: 'Замени URL на свой API и запусти: node fetch.js'
      },
      python: {
        code: 'import requests\n\nresponse = requests.get("https://api.example.com/data", timeout=10)\nresponse.raise_for_status()\nprint(response.json())',
        run: 'Установи: pip install requests; замени URL и запусти скрипт'
      }
    },
    {
      id: 'fibonacci',
      title: 'числа Фибоначчи',
      re: /фибонач/,
      python: {
        code: 'def fib(n):\n    a, b = 0, 1\n    result = []\n    for _ in range(n):\n        result.append(a)\n        a, b = b, a + b\n    return result\n\nprint(fib(10))',
        run: 'Сохрани в fib.py и запусти: python fib.py'
      },
      js: {
        code: 'function fib(n) {\n  const result = [0, 1];\n  for (let i = 2; i < n; i++) {\n    result.push(result[i - 1] + result[i - 2]);\n  }\n  return result.slice(0, n);\n}\n\nconsole.log(fib(10));',
        run: 'Сохрани в fib.js и запусти: node fib.js'
      }
    },
    {
      id: 'factorial',
      title: 'факториал',
      re: /факториал/,
      python: {
        code: 'def factorial(n):\n    if n < 0:\n        raise ValueError("Число должно быть неотрицательным")\n    result = 1\n    for i in range(2, n + 1):\n        result *= i\n    return result\n\nprint(factorial(5))',
        run: 'Сохрани в factorial.py и запусти: python factorial.py'
      },
      js: {
        code: 'function factorial(n) {\n  if (n < 0) throw new Error("Число должно быть неотрицательным");\n  let result = 1;\n  for (let i = 2; i <= n; i++) result *= i;\n  return result;\n}\n\nconsole.log(factorial(5));',
        run: 'Сохрани в factorial.js и запусти: node factorial.js'
      }
    },
    {
      id: 'prime',
      title: 'проверка простого числа',
      re: /прост(?:ое|ые|ых)\s+числ|проверка\s+на\s+прост/,
      python: {
        code: 'def is_prime(n):\n    if n < 2:\n        return False\n    if n == 2:\n        return True\n    if n % 2 == 0:\n        return False\n    i = 3\n    while i * i <= n:\n        if n % i == 0:\n            return False\n        i += 2\n    return True\n\nfor number in range(20):\n    print(number, is_prime(number))',
        run: 'Сохрани в prime.py и запусти: python prime.py'
      },
      js: {
        code: 'function isPrime(n) {\n  if (n < 2) return false;\n  if (n % 2 === 0) return n === 2;\n  for (let i = 3; i * i <= n; i += 2) {\n    if (n % i === 0) return false;\n  }\n  return true;\n}\n\nconsole.log(isPrime(17));',
        run: 'Сохрани в prime.js и запусти: node prime.js'
      }
    },
    {
      id: 'fizzbuzz',
      title: 'FizzBuzz',
      re: /fizz\s*buzz|физ\s*баз/,
      python: {
        code: 'for number in range(1, 101):\n    if number % 15 == 0:\n        print("FizzBuzz")\n    elif number % 3 == 0:\n        print("Fizz")\n    elif number % 5 == 0:\n        print("Buzz")\n    else:\n        print(number)',
        run: 'Сохрани в fizzbuzz.py и запусти: python fizzbuzz.py'
      },
      js: {
        code: 'for (let number = 1; number <= 100; number++) {\n  let line = "";\n  if (number % 3 === 0) line += "Fizz";\n  if (number % 5 === 0) line += "Buzz";\n  console.log(line || number);\n}',
        run: 'Сохрани в fizzbuzz.js и запусти: node fizzbuzz.js'
      }
    },
    {
      id: 'reverse-string',
      title: 'переворот строки',
      re: /переверн\w*\s+строк|обратн\w*\s+порядок.*строк|reverse.*string/,
      python: {
        code: 'text = "Привет, мир"\nprint(text[::-1])',
        run: 'Сохрани в reverse.py и запусти: python reverse.py'
      },
      js: {
        code: 'const text = "Привет, мир";\nconsole.log([...text].reverse().join(""));',
        run: 'Сохрани в reverse.js и запусти: node reverse.js'
      }
    },

    {
      id: 'sort',
      title: 'сортировка',
      re: /сортиров|отсортируй|упорядоч/,
      python: {
        code: 'numbers = [5, 2, 9, 1]\nprint(sorted(numbers))',
        run: 'Сохрани в sort.py и запусти: python sort.py'
      },
      js: {
        code: 'const numbers = [5, 2, 9, 1];\nnumbers.sort((a, b) => a - b);\nconsole.log(numbers);',
        run: 'Сохрани в sort.js и запусти: node sort.js'
      }
    },
    {
      id: 'palindrome',
      title: 'проверка палиндрома',
      re: /палиндром/,
      python: {
        code: 'def is_palindrome(text):\n    cleaned = "".join(ch.lower() for ch in text if ch.isalnum())\n    return cleaned == cleaned[::-1]\n\nprint(is_palindrome("А роза упала на лапу Азора"))',
        run: 'Сохрани в palindrome.py и запусти: python palindrome.py'
      },
      js: {
        code: 'function isPalindrome(text) {\n  const cleaned = text.toLowerCase().replace(/[^a-zа-яё0-9]/gi, "");\n  return cleaned === cleaned.split("").reverse().join("");\n}\n\nconsole.log(isPalindrome("А роза упала на лапу Азора"));',
        run: 'Сохрани в palindrome.js и запусти: node palindrome.js'
      }
    },
    {
      id: 'password',
      title: 'генератор паролей',
      re: /парол/,
      python: {
        code: 'import secrets\nimport string\n\nalphabet = string.ascii_letters + string.digits + "!@#$%^&*"\npassword = "".join(secrets.choice(alphabet) for _ in range(16))\nprint(password)',
        run: 'Сохрани в password.py и запусти: python password.py'
      },
      js: {
        code: 'const alphabet = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*";\nconst values = crypto.getRandomValues(new Uint32Array(16));\nconst password = Array.from(values, n => alphabet[n % alphabet.length]).join("");\nconsole.log(password);',
        run: 'Сохрани в password.js и запусти: node password.js'
      }
    },
    {
      id: 'csv',
      title: 'разбор CSV',
      re: /csv/,
      python: {
        code: 'import csv\n\nwith open("data.csv", newline="", encoding="utf-8") as f:\n    for row in csv.DictReader(f):\n        print(row)',
        run: 'Положи data.csv рядом и запусти скрипт'
      },
      js: {
        code: 'const csv = `name,age\\nAnna,28\\nIvan,34`;\nconst rows = csv.trim().split("\\n").map(line => line.split(","));\nconst headers = rows.shift();\nconst data = rows.map(row => Object.fromEntries(headers.map((key, i) => [key, row[i]])));\nconsole.log(JSON.stringify(data, null, 2));',
        run: 'Сохрани в csv.js и запусти: node csv.js'
      }
    },
    {
      id: 'file',
      title: 'чтение файла',
      re: /файл|прочитать|строк[иу]\s+из/,
      python: {
        code: 'with open("input.txt", "r", encoding="utf-8") as f:\n    for line in f:\n        print(line.rstrip())',
        run: 'Положи input.txt рядом и запусти скрипт'
      }
    },
    {
      id: 'telegram',
      title: 'телеграм-бот',
      re: /телеграм|telegram|бот[ае]?/,
      python: {
        code: 'from aiogram import Bot, Dispatcher\nimport asyncio\n\nBOT_TOKEN = "ВАШ_ТОКЕН"\nbot = Bot(token=BOT_TOKEN)\ndp = Dispatcher()\n\n@dp.message()\nasync def echo(message):\n    await message.answer(message.text)\n\nasync def main():\n    await dp.start_polling(bot)\n\nif __name__ == "__main__":\n    asyncio.run(main())',
        run: 'Установи: pip install aiogram; вставь токен и запусти python bot.py'
      }
    },
    {
      id: 'guess',
      title: 'игра «угадай число»',
      re: /угадай|угадыва|игр[ауы]/,
      python: {
        code: 'import random\n\ndef main():\n    secret = random.randint(1, 100)\n    while True:\n        guess = int(input("Угадай число от 1 до 100: "))\n        if guess == secret:\n            print("Верно!")\n            break\n        print("Больше" if guess < secret else "Меньше")\n\nif __name__ == "__main__":\n    main()',
        run: 'Сохрани в guess.py и запусти: python guess.py'
      }
    },
    {
      id: 'sql-join',
      title: 'SQL JOIN',
      re: /join|соедин|связать таблиц/,
      sql: {
        code: 'SELECT o.id, u.name, o.total\nFROM orders o\nJOIN users u ON u.id = o.user_id\nWHERE o.status = \'paid\'\nORDER BY o.created_at DESC;',
        run: 'Выполни запрос в своей базе; проверь имена таблиц и ключей'
      }
    },
    {
      id: 'sql-select',
      title: 'SQL SELECT',
      re: /sql|select|база данных|бд/,
      sql: {
        code: 'SELECT id, name, email\nFROM users\nWHERE created_at >= \'2026-01-01\'\nORDER BY created_at DESC\nLIMIT 20;',
        run: 'Выполни запрос в своей базе; замени таблицу и поля на свои'
      }
    },
    {
      id: 'html-page',
      title: 'HTML-страница',
      re: /html|страниц|сайт|лендинг/,
      html: {
        code: '<!DOCTYPE html>\n<html lang="ru">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>Моя страница</title>\n  <style>\n    body { font-family: system-ui, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 20px; }\n    h1 { color: #1f2937; }\n  </style>\n</head>\n<body>\n  <h1>Привет, мир!</h1>\n  <p>Это минимальная адаптивная страница.</p>\n</body>\n</html>',
        run: 'Сохрани в index.html и открой двойным кликом'
      }
    },
    {
      id: 'json-format',
      title: 'форматирование JSON',
      re: /json/,
      js: {
        code: 'const data = {"name":"Anna","age":28,"skills":["js","python"]};\nconsole.log(JSON.stringify(data, null, 2));',
        run: 'Сохрани в json.js и запусти: node json.js'
      }
    },
    {
      id: 'express',
      title: 'Express API',
      re: /express|сервер|api сервер/,
      js: {
        code: 'const express = require("express");\nconst app = express();\n\napp.get("/api/hello", (req, res) => {\n  res.json({ message: "Привет" });\n});\n\napp.listen(3000, () => console.log("http://localhost:3000"));',
        run: 'Установи: npm install express; запусти: node server.js'
      }
    },
    {
      id: 'flask',
      title: 'Flask API',
      re: /flask|питон.*сервер|api.*python/,
      python: {
        code: 'from flask import Flask, jsonify\n\napp = Flask(__name__)\n\n@app.get("/api/hello")\ndef hello():\n    return jsonify(message="Привет")\n\nif __name__ == "__main__":\n    app.run(debug=True)',
        run: 'Установи: pip install flask; запусти: python app.py'
      }
    }
  ];

  function normalize(text) {
    return String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9+#.]+/gi, ' ').trim();
  }

  function detectLanguage(norm) {
    if (/python|питон/.test(norm)) return 'python';
    if (/javascript|js\b|джаваскрипт/.test(norm)) return 'js';
    if (/sql|select|join|база данных|бд/.test(norm)) return 'sql';
    if (/html|страниц|сайт|лендинг/.test(norm)) return 'html';
    return 'python';
  }

  function plan(raw) {
    const norm = normalize(raw);
    if (!norm) return null;

    const lang = detectLanguage(norm);
    const matching = RECIPES.filter(item => item.re.test(norm));
    if (!matching.length) return null;

    // Сначала ищем рецепт, который умеет запрошенный язык.
    const recipe = matching.find(item => item[lang]) || matching[0];
    if (!recipe) return null;

    const supported = ['python', 'js', 'sql', 'html'].filter(key => recipe[key]);
    if (!supported.length) return null;

    const selected = supported.includes(lang) ? lang : supported[0];
    const implementation = recipe[selected];

    return {
      id: recipe.id,
      title: recipe.title,
      language: selected,
      code: implementation.code,
      run: implementation.run,
      supported,
      requestedLanguage: lang
    };
  }

  function languageLabel(lang) {
    return {
      python: 'Python',
      js: 'JavaScript',
      sql: 'SQL',
      html: 'HTML'
    }[lang] || lang;
  }

  function generate(raw) {
    const result = plan(raw);
    if (!result) return null;

    const note = result.language !== result.requestedLanguage
      ? ` На ${languageLabel(result.requestedLanguage)} готового рецепта нет, поэтому пример на ${languageLabel(result.language)}.`
      : '';

    return {
      text: `Вот минимальный пример на ${languageLabel(result.language)} для задачи «${result.title}»:\n\n` +
        `${result.code}\n\n${result.run}.${note}` +
        ' Скажи, какие входные данные и результат нужны, — добавлю проверки и обработку ошибок.',
      ...result
    };
  }

  global.BotCodegen = {
    plan,
    generate,
    recipes: RECIPES.map(item => ({
      id: item.id,
      title: item.title,
      languages: ['python', 'js', 'sql', 'html'].filter(key => item[key])
    }))
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotCodegen;
  }
})(typeof window !== 'undefined' ? window : globalThis);
