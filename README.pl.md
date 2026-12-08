# Chalk

**Zamień dowolnego agenta programistycznego obsługującego MCP w prawdziwego nauczyciela.**

Chalk domyślnie odpowiada krótkim wyjaśnieniem w czacie. Poproś wyraźnie o interaktywną symulację, aby uruchomić gotowy szablon, albo o pełną lekcję, aby przygotować własną. Przeglądarka nie otwiera się automatycznie. Obsługiwany jest polski i angielski.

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

Skill dobiera sposób działania do polecenia:

| Polecenie | Zachowanie |
|---|---|
| „Wytłumacz, jak działa RSA” | Krótkie wyjaśnienie w czacie: zwykle 3–6 zdań, jeden przykład i najwyżej jeden istotny wzór. Bez MCP i animacji. |
| „Wytłumacz dokładniej” | Dłuższa odpowiedź tekstowa, bez automatycznego tworzenia lekcji. |
| „Pokaż interaktywną symulację rzutu ukośnego” | Gotowy szablon przez `show_template`; najwyżej jedno wyszukanie identyfikatora. Bez pobierania i przepisywania całego JSON. |
| „Zrób pełną lekcję z animacją o RSA” | Tworzenie własnej lekcji. Generowanie treści, sprawdzanie nowych obliczeń i śledzenie kodu może potrwać dłużej i kosztować więcej. |
| „Otwórz symulację w przeglądarce” | Wyraźne polecenie użycia przeglądarki. |

`/chalk` uruchamia instrukcje skilla, ale nie wymusza animacji. Gotowe szablony obejmują rzut ukośny, wahadło, sprężyny, równię, zderzenia, obwód RC, fale, pochodną, sumy Riemanna, okrąg jednostkowy i przykład cząstki. RSA nie ma gotowego szablonu. Gdy brak pasującego szablonu symulacji, tryb szybki daje krótkie wyjaśnienie; aby zbudować własną wizualizację, poproś o pełną lub własną lekcję.

**Gdzie pojawia się animacja:** `display: "auto"` osadza widok, jeśli klient zgłasza obsługę MCP Apps. W przeciwnym razie zwraca lokalny link bez otwierania okna. `display: "chat"` również nie otwiera przeglądarki, ale nie dodaje aplikacji obsługi osadzania. Tylko `display: "browser"` pozwala otworzyć przeglądarkę automatycznie (chyba że `CHALK_NO_OPEN=1`). Widok osadzony nie został sprawdzony od początku do końca w Claude Desktop; aplikacja musi zezwalać na lokalny adres ramki.

**Koszt i czas:** zwykłe wyjaśnienia nie używają narzędzi. Gotowe symulacje korzystają z lekcji po stronie serwera. `show_lesson` sam waliduje własną lekcję, więc nie wymaga osobnego `validate_lesson`. Aktywność ucznia jest pobierana tylko wtedy, gdy jest potrzebna. Skill unika powtarzania pytania, ale nie usuwa tokenów już przesłanych ani historii rozmowy zarządzanej przez aplikację. Nie podajemy niezmierzonego procentu oszczędności kredytów.

**Instalacja:** MCP i skill to osobne elementy. Dodanie MCP nie instaluje skilla. W Claude Code po zbudowaniu uruchom `node packages/mcp-server/bundle/cli.js install-skill claude --global`, a potem otwórz nową sesję. W zwykłym czacie Claude wgraj ZIP z folderem `skills/chalk` przez Customize → Skills i włącz skill; MCP skonfiguruj osobno. Samo podmienienie ZIP-a nie aktualizuje MCP. Zainstalowany skill nie gwarantuje dostępu do narzędzi ani widoku osadzonego.

### Narzędzia MCP

| Narzędzie | Co robi |
|---|---|
| `list_templates` | szablony lekcji dla każdego rodzaju wizualizacji (rzut, wahadło, sprężyny, zderzenia, obwód RC, fale, styczna, sumy Riemanna, okrąg jednostkowy, …) |
| `validate_lesson` | schemat Zod + kontrole semantyczne (istnieją podświetlane elementy, parametry w zakresie suwaków, wyrażenia się parsują, każdy wzór coś podświetla, jest tekst w głównym języku) |
| `preview_visual` | render w Chromium bez okna → zrzut ekranu, błędy konsoli i raportowane metryki |
| `show_template` | uruchomienie gotowej lekcji po id bez przesyłania całego JSON |
| `show_lesson` | walidacja i pokazanie własnej lekcji; zwraca URL i id; przeglądarka tylko na prośbę |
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
