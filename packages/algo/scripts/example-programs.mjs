export const programs = {
  "bubble-sort": {
    code: `def bubble_sort(a):
    for end in range(len(a) - 1, 0, -1):
        for i in range(end):
            j = i + 1
            if a[i] > a[j]:
                a[i], a[j] = a[j], a[i]
    return a

print(bubble_sort([5, 1, 4, 2]))
`,
    structures: [{ variable: "a", as: "array", pointers: ["i", "j"] }],
    notes: [
      ["for end in range(len(a) - 1, 0, -1):",
        "Shrink the range after each pass because the maximum of the unsorted prefix has reached its final position.",
        "Po każdym przebiegu skracamy zakres, bo największy element nieposortowanego prefiksu trafił już na swoje miejsce."],
      ["j = i + 1",
        "Comparing neighbors moves a large value one position at a time, so it can travel all the way to the end of the range.",
        "Porównywanie sąsiadów przesuwa dużą wartość o jedną pozycję naraz, dzięki czemu może ona dotrzeć aż do końca zakresu."],
      ["if a[i] > a[j]:",
        "A strict comparison preserves the original order of equal elements.",
        "Ostre porównanie zachowuje pierwotną kolejność elementów o równych kluczach."],
      ["a[i], a[j] = a[j], a[i]",
        "Exchanging a reversed pair corrects its relative order without disturbing the sorted suffix.",
        "Zamiana odwróconej pary porządkuje te dwa elementy, nie naruszając posortowanego sufiksu."],
    ],
  },
  quicksort: {
    code: `def partition(a, lo, hi):
    pivot = a[hi]
    i = lo
    for j in range(lo, hi):
        if a[j] <= pivot:
            a[i], a[j] = a[j], a[i]
            i += 1
    a[i], a[hi] = a[hi], a[i]
    return i

def quicksort(a, lo, hi):
    if lo >= hi:
        return
    p = partition(a, lo, hi)
    quicksort(a, lo, p - 1)
    quicksort(a, p + 1, hi)

a = [5, 2, 8, 1, 9, 3]
quicksort(a, 0, len(a) - 1)
print(a)
`,
    structures: [{ variable: "a", as: "array", pointers: ["lo", "hi", "i", "j", "p"] }],
    notes: [
      ["if lo >= hi:",
        "An empty range or a range of one element is already sorted, which gives the recursion its base case.",
        "Pusty zakres lub zakres jednoelementowy jest już posortowany, więc stanowi przypadek bazowy rekurencji."],
      ["pivot = a[hi]",
        "Using the last element as the pivot lets the scan leave it in place until the partition boundary is known.",
        "Wybór ostatniego elementu jako osiowego pozwala zostawić go na miejscu, dopóki nie ustalimy granicy podziału."],
      ["if a[j] <= pivot:",
        "The pointer `i` marks the first slot after the elements at most as large as the pivot.",
        "Wskaźnik `i` wyznacza pierwszą pozycję za elementami nie większymi od elementu osiowego."],
      ["a[i], a[j] = a[j], a[i]",
        "Moving this value across the boundary extends the prefix of values at most as large as the pivot.",
        "Przeniesienie tej wartości przez granicę wydłuża prefiks elementów nie większych od elementu osiowego."],
      ["a[i], a[hi] = a[hi], a[i]",
        "Putting the pivot at the boundary fixes its final index because all larger elements are to its right.",
        "Umieszczenie elementu osiowego na granicy ustala jego końcowy indeks, bo wszystkie większe elementy są po jego prawej stronie."],
      ["quicksort(a, lo, p - 1)",
        "The call stack holds the unfinished right range while the left range is sorted. Both recursive calls can skip the pivot.",
        "Stos wywołań przechowuje niedokończony prawy zakres podczas sortowania lewego. Oba wywołania rekurencyjne mogą pominąć element osiowy."],
    ],
  },
  "binary-search": {
    code: `def binary_search(a, target):
    lo, hi = 0, len(a) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if a[mid] == target:
            return mid
        if a[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1

print(binary_search([1, 3, 5, 7, 9, 11, 13], 9))
`,
    structures: [{ variable: "a", as: "array", pointers: ["lo", "mid", "hi"] }],
    notes: [
      ["while lo <= hi:",
        "These inclusive bounds keep every possible match inside the remaining range. Crossed bounds mean the range is empty.",
        "Domknięte granice obejmują wszystkie możliwe trafienia. Gdy dolna granica przekroczy górną, zakres jest pusty."],
      ["mid = (lo + hi) // 2",
        "Checking the middle keeps the largest possible remaining range near half its previous size.",
        "Sprawdzenie środkowej pozycji zmniejsza największy możliwy pozostały zakres mniej więcej o połowę."],
      ["lo = mid + 1",
        "Sorted order rules out the middle element and every element to its left when the middle value is too small.",
        "Dzięki uporządkowaniu tablicy zbyt mały element środkowy wyklucza też wszystkie elementy po jego lewej stronie."],
      ["hi = mid - 1",
        "When the middle value is too large, it also rules out all values to its right.",
        "Gdy środkowa wartość jest zbyt duża, można też odrzucić wszystkie wartości po jej prawej stronie."],
      ["return mid",
        "The comparison established equality, so this index is a witness that the target exists.",
        "Porównanie potwierdziło równość, więc znaleziony indeks wskazuje wystąpienie szukanej wartości."],
    ],
  },
  bfs: {
    code: `from collections import deque

def bfs(graph, start):
    queue = deque([start])
    seen = {start}
    order = []
    while queue:
        node = queue.popleft()
        order.append(node)
        for neighbor in graph[node]:
            if neighbor not in seen:
                seen.add(neighbor)
                queue.append(neighbor)
    return order

graph = {0: [1, 2], 1: [0, 3], 2: [0, 3], 3: [1, 2, 4], 4: [3]}
print(bfs(graph, 0))
`,
    structures: [{ variable: "graph", as: "graph" }, { variable: "queue", as: "array", pointers: [] }],
    notes: [
      ["queue = deque([start])",
        "A deque gives constant-time removal from the front while preserving discovery order.",
        "Kolejka dwustronna pozwala zdejmować elementy z początku w stałym czasie i zachowuje kolejność odkrywania."],
      ["node = queue.popleft()",
        "Processing the oldest waiting vertex makes breadth-first search finish each distance layer before moving farther.",
        "Przetworzenie najwcześniej odkrytego wierzchołka sprawia, że przeszukiwanie wszerz kończy każdą warstwę odległości przed przejściem dalej."],
      ["seen.add(neighbor)",
        "Marking a vertex on discovery prevents two paths through a cycle from adding it to the queue twice.",
        "Oznaczenie wierzchołka w chwili odkrycia zapobiega dwukrotnemu dodaniu go do kolejki, gdy prowadzą do niego dwie drogi w cyklu."],
      ["return order",
        "Every reachable vertex has left the queue exactly once, so the order records a complete traversal from the start vertex.",
        "Każdy osiągalny wierzchołek opuścił kolejkę dokładnie raz, więc zapisana kolejność obejmuje pełne przejście od wierzchołka startowego."],
    ],
  },
  fibonacci: {
    code: `def fib(n):
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)

def fib_memo(n, memo):
    if n in memo:
        return memo[n]
    if n < 2:
        memo[n] = n
    else:
        memo[n] = fib_memo(n - 1, memo) + fib_memo(n - 2, memo)
    return memo[n]

print(fib(6))
memo = {}
print(fib_memo(6, memo))
`,
    notes: [
      ["return fib(n - 1) + fib(n - 2)",
        "The two branches share smaller subproblems, so the plain recursion builds repeated subtrees.",
        "Obie gałęzie mają wspólne mniejsze podproblemy, dlatego zwykła rekurencja tworzy powtarzające się poddrzewa."],
      ["return n",
        "For zero and one the answer is known directly. These base cases stop the recursion.",
        "Dla zera i jedynki wynik znamy od razu. Te przypadki bazowe zatrzymują rekurencję."],
      ["memo[n] = n",
        "Saving even the base cases gives every later call the same direct cache lookup.",
        "Zapisywanie także przypadków bazowych pozwala każdemu kolejnemu wywołaniu odczytać wynik bezpośrednio z pamięci podręcznej."],
      ["return memo[n]",
        "A cache hit ends this branch immediately because Fibonacci depends only on the argument.",
        "Trafienie w pamięci podręcznej natychmiast kończy tę gałąź, ponieważ wartość Fibonacciego zależy tylko od argumentu.", 0],
      ["print(fib_memo(6, memo))",
        "Both versions use the same recurrence. Sharing one memo across calls removes the repeated computation.",
        "Obie wersje korzystają z tej samej zależności rekurencyjnej. Wspólna pamięć podręczna eliminuje powtarzanie obliczeń."],
    ],
  },
  "two-pointers": {
    code: `def pair_sum(a, target):
    left, right = 0, len(a) - 1
    while left < right:
        total = a[left] + a[right]
        if total == target:
            return left, right
        if total < target:
            left += 1
        else:
            right -= 1
    return None

print(pair_sum([1, 2, 4, 7, 11, 15], 13))
`,
    structures: [{ variable: "a", as: "array", pointers: ["left", "right"] }],
    notes: [
      ["while left < right:",
        "The pointers must refer to distinct elements, since each position can be used only once.",
        "Wskaźniki muszą wskazywać różne elementy, ponieważ każdej pozycji wolno użyć tylko raz."],
      ["left += 1",
        "The current right element gives the largest possible sum with the current left element. If that sum is too small, the left element cannot work.",
        "Bieżący prawy element daje największą możliwą sumę z bieżącym lewym. Jeśli ta suma jest za mała, lewy element można odrzucić."],
      ["right -= 1",
        "The current left element gives the smallest possible sum with the current right element. If that sum is too large, the right element cannot work.",
        "Bieżący lewy element daje najmniejszą możliwą sumę z bieżącym prawym. Jeśli ta suma jest za duża, prawy element można odrzucić."],
      ["return left, right",
        "The two indices certify the target sum. Each failed comparison discarded one position, keeping the scan linear.",
        "Znaleziona para indeksów potwierdza szukaną sumę. Każde nieudane porównanie usuwało jedną pozycję, więc przeszukiwanie ma złożoność liniową."],
    ],
  },
};
