# Chalk

**Zamień dowolnego agenta programistycznego obsługującego MCP w prawdziwego nauczyciela.**

Zapytaj: *„Wytłumacz, dlaczego zasięg rzutu jest największy przy 45°”*. Zamiast ściany tekstu agent
przygotuje interaktywną lekcję, a Chalk otworzy ją w przeglądarce:

1. **Najpierw intuicja:** historia albo pytanie, nigdy wzór na początek.
2. **Przewidywanie:** zanim symulacja się odblokuje, musisz zgadnąć wynik.
3. **Symulacja na żywo** z suwakami, liczona przez przetestowane silniki (całkowanie równań różniczkowych,
   fizyka Rapier, wykresy Mafs, prawdziwe śledzenie wykonania kodu Pythona).
4. **Wyprowadzenie krok po kroku:** każdy wzór podświetla odpowiedni element wizualizacji.
5. **Częste błędy w rozumowaniu.**
6. **Pytanie sprawdzające:** odpowiedź weryfikuje **SymPy**, nigdy model.

Angielski i polski są pełnoprawne: polska lekcja używa przecinka dziesiętnego (`9,81`), zapisu `tg x`, `ctg x`
i polskich etykiet, a przełącznik EN/PL zmienia cały interfejs i treść.

> **[Miejsce na GIF demo: `docs/demo.gif`]**: lekcja o rzucie ukośnym od przewidywania do sprawdzonej odpowiedzi.

🇬🇧 [Read in English](README.md)

---

## Dlaczego

Modele językowe dobrze tłumaczą, ale źle liczą. Chalk dzieli pracę: **model planuje i wyjaśnia,
deterministyczny kod liczy i rysuje.** Fizykę i matematykę liczą przetestowane silniki, algorytmy są naprawdę
wykonywane i śledzone, a odpowiedzi sprawdza SymPy. Model nigdy nie wymyśla liczb ani przebiegów programu.

Zakres: dowolne zjawisko fizyczne, pojęcie matematyczne lub algorytm, bez zamkniętego katalogu. Wahadło
podwójne to po prostu nowa lekcja typu `ode`, którą pisze agent, bez dopisywania kodu silnika.

## Instalacja

Wymagania: **Node.js ≥ 20**, **Python ≥ 3.10 z SymPy** (`pip install sympy`; jeśli masz
[uv](https://docs.astral.sh/uv/), Chalk sam użyje `uv run --with sympy`), opcjonalnie Chromium dla
`preview_visual` (`npx playwright-core install chromium-headless-shell`).

> ⚠️ Pakiet `chalk-mcp` nie jest jeszcze opublikowany w npm. Do tego czasu użyj instalacji
> [ze źródeł](#ze-źródeł) i zastąp `npx -y chalk-mcp` przez `node /ścieżka/do/chalk/packages/mcp-server/bundle/cli.js`.

### Claude Code

```bash
claude mcp add chalk -- npx -y chalk-mcp
npx -y chalk-mcp install-skill claude            # kopiuje skill do .claude/skills/chalk/
# albo dla wszystkich projektów:  npx -y chalk-mcp install-skill claude --global   (~/.claude/skills/chalk/)
```

### Codex

Dodaj serwer do `~/.codex/config.toml`:

```toml
[mcp_servers.chalk]
command = "npx"
args = ["-y", "chalk-mcp"]
```

albo uruchom `codex mcp add chalk -- npx -y chalk-mcp`. Potem przekaż Codexowi instrukcje nauczyciela, jako
skill albo jako sekcję AGENTS.md:

```bash
npx -y chalk-mcp install-skill codex --global    # ~/.agents/skills/chalk/SKILL.md (skille Codexa)
# albo dopisz sekcję AGENTS.md do globalnych instrukcji:
cat "$(npx -y chalk-mcp skill-path)/AGENTS.md" >> ~/.codex/AGENTS.md
```

### Cursor, Antigravity i inni klienci MCP

Zarejestruj serwer stdio z poleceniem `npx` i argumentami `["-y", "chalk-mcp"]`, np. w `.cursor/mcp.json`:

```json
{ "mcpServers": { "chalk": { "command": "npx", "args": ["-y", "chalk-mcp"] } } }
```

Następnie dodaj zasady z [`skills/chalk/AGENTS.md`](skills/chalk/AGENTS.md) do reguł lub instrukcji klienta.

### Ze źródeł

```bash
git clone https://github.com/locky-3/chalk && cd chalk
pnpm install && pnpm build && pnpm bundle
claude mcp add chalk -- node "$PWD/packages/mcp-server/bundle/cli.js"
node packages/mcp-server/bundle/cli.js install-skill claude
```

## Jak używać

Po prostu zapytaj, po polsku albo po angielsku:

- *„Wytłumacz, dlaczego zasięg rzutu jest największy przy 45°.”*
- *„Zasymuluj wahadło podwójne.”*
- *„Wytłumacz, czym jest pochodna”* / *„czym jest całka oznaczona”*.
- *„Pokaż jak działa ten kod:”* i wklej swój quicksort.

Agent wywołuje `list_templates`, pisze lekcję, sprawdza każdą liczbę przez `verify_math` (a kod śledzi
przez `trace_code`), uruchamia `validate_lesson` i `show_lesson`, które otwiera
`http://127.0.0.1:4747/?lesson=…`. Pobaw się lekcją i wróć do czatu: agent odczyta twoje działania przez
`get_student_activity` i dostosuje wyjaśnienie. Błędne przewidywanie dostaje wyjaśnienie dokładnie tego
błędu w rozumowaniu.

### Narzędzia MCP

| Narzędzie | Co robi |
|---|---|
| `list_templates` | szablony lekcji dla każdego rodzaju wizualizacji (rzut, wahadło, sprężyny, zderzenia, obwód RC, fale, styczna, sumy Riemanna, okrąg jednostkowy, …) |
| `validate_lesson` | schemat Zod + kontrole semantyczne (istnieją podświetlane elementy, parametry w zakresie suwaków, wyrażenia się parsują, każdy wzór coś podświetla, jest tekst w głównym języku) |
| `preview_visual` | render w Chromium bez okna → zrzut ekranu, błędy konsoli i raportowane metryki |
| `show_lesson` | walidacja, zapis, wysłanie lekcji do przeglądarki przez WebSocket, otwarcie przeglądarki; zwraca `url` i `lessonId` |
| `trace_code` | uruchamia Pythona w ograniczonej piaskownicy (3 s, 2000 kroków, dozwolone importy) i zwraca prawdziwy przebieg |
| `verify_math` | SymPy: `equivalent`, `solve`, `simplify`, `numeric`; przyjmuje `9,81` i `9.81`, `tg` i `tan` |
| `get_student_activity` | przewidywania, ruchy suwaków, obejrzane kroki i odpowiedzi ucznia |

Zasoby: `chalk://schema` (JSON Schema lekcji), `chalk://glossary` (słowniczek EN↔PL), `chalk://examples/*`.

### Konfiguracja

| Zmienna | Domyślnie | Znaczenie |
|---|---|---|
| `CHALK_PORT` | `4747` | port przeglądarkowego widoku lekcji (jeśli zajęty, użyty zostanie następny wolny) |
| `CHALK_NO_OPEN` | brak | `1` = nigdy nie otwieraj przeglądarki automatycznie |
| `CHALK_PYTHON` | auto | interpreter Pythona z SymPy |

Serwer widoku nasłuchuje tylko na `127.0.0.1` i odrzuca żądania z innymi nazwami hosta.

## Jak to działa

```
agent ──MCP/stdio──▶ chalk-mcp ──HTTP/WS (127.0.0.1)──▶ widok lekcji (React, KaTeX, Mafs, three.js)
                       │  ├─ @chalk/schema   schemat lekcji w Zod → JSON Schema
                       │  ├─ @chalk/sims     ode (RK4/RK45), world (Rapier), math, piaskownica code
                       │  ├─ @chalk/algo     przebieg → tablice, wskaźniki, drzewa, grafy, stos wywołań
                       │  └─ @chalk/i18n     interfejs EN/PL, słowniczek, formatNumber, makra KaTeX
                       └─ python/  sympy_check.py (odpowiedzi)   tracer.py (piaskownica sys.settrace)
```

Lekcja to JSON: `hook → prediction → visual → steps → misconceptions → check → summary`. Rodzaje
wizualizacji, od najbardziej deterministycznej: `ode` (stan i pochodne jako wyrażenia matematyczne, a silnik
całkuje), `world` (bryły sztywne, połączenia i tarcie w Rapier), `math` (funkcje, styczne, pola, pola
wektorowe, powierzchnie 3D sterowane suwakami), `algorithm` (prawdziwy przebieg programu) oraz `code`
(furtka awaryjna: p5.js / three.js w odizolowanym iframe bez dostępu do sieci, który musi zadeklarować swoje
równania i metrykę poprawności). Wyrażenia są parsowane przez gramatykę mathjs z białą listą i nigdy nie
trafiają do `eval`.

Pełne kontrakty: [`docs/CONTRACTS.md`](docs/CONTRACTS.md). Decyzje projektowe: [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Jak pomóc

Zapraszamy do współpracy, szczególnie przy szablonach, tłumaczeniach i nowych elementach wizualizacji.

```bash
pnpm install
pnpm build          # schema → i18n → sims/algo → mcp-server/viewer
pnpm test           # vitest we wszystkich pakietach
pnpm typecheck
pnpm test:py        # pytest dla python/ (przez uv)
pnpm dev:viewer     # serwer deweloperski widoku; strona dev pokazuje wszystkie przykłady po EN i PL
pnpm bundle && pnpm test:e2e   # zbudowanie chalk-mcp; testy e2e przez MCP Inspector i preview_visual w Chromium
```

- **Gdzie co jest:** tabela właścicieli w [`docs/CONTRACTS.md`](docs/CONTRACTS.md). Schemat
  (`packages/schema`) jest jedynym źródłem prawdy. Zmiany w nim zgłaszaj w
  [`docs/CONTRACT_REQUESTS.md`](docs/CONTRACT_REQUESTS.md).
- **Oba języki:** każdy tekst w interfejsie idzie przez `@chalk/i18n` (`t()`), a każde pole `LocalizedText`
  w szablonach i przykładach ma `en` i `pl`. Terminologia zgodnie z
  [`packages/i18n/glossary.json`](packages/i18n/glossary.json).
- **Żadnych wymyślonych liczb:** liczby w przykładach i szablonach licz przez `python/sympy_check.py` albo
  test silnika, a przebiegi algorytmów generuj przez `python/tracer.py`.
- **Testy:** nowe silniki wymagają testów porównujących z rozwiązaniami analitycznymi, a nowe szablony
  testu ich głównej tezy.
- **Commity:** konwencja conventional commits (`feat(sims): …`, `fix(viewer): …`); kod i komentarze po angielsku.

## Licencja

[MIT](LICENSE)
