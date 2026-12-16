#!/bin/sh
umask 077
# =====================================================================
# CÓPIA DIÁRIA DO CONTEÚDO — Juventude Sport Campinense
# =====================================================================
# Uma execução por dia, às 03h00 de Portugal continental. Faz três coisas e
# mais nenhuma:
#
#   1. php api/backup.php --conteudo      (as duas origens)
#   2. php api/backup.php --verificar --profundo
#   3. php api/backup.php --relatorio
#
# NÃO APAGA NADA. Não passa --limpar, não passa --aplicar e não passa
# --iniciar: a retenção e as eliminações ficam onde estão, desligadas. E não
# fica pela afirmação — fotografa a pasta de cópias antes e depois e confirma
# que NENHUMA linha da fotografia de antes desapareceu nem mudou.
#
# NÃO MODIFICA o api/backup.php nem nada do site: só o chama.
#
# COMO SE SABE QUE CORREU MAL
# Em dia bom, não escreve nada na saída: o cron não manda email. Em dia mau,
# escreve um resumo no CANAL DE ERROS, e é esse texto que faz o cPanel mandar
# o email — não o código de saída, que o cron não lê. Com o >/dev/null na
# linha do cron, o sucesso vai para o lixo e só o erro chega ao correio.
#
# OS DOIS REGISTOS
#   jsc-backup.log          história compacta, ~8 linhas por dia, cortada nas
#                           últimas JSC_LOG_GUARDA linhas.
#   jsc-backup-ultima.txt   a saída da execução mais recente, reescrita todos
#                           os dias. As linhas de ERRO e o resumo vão lá
#                           INTEIROS; das linhas OK, iguais entre si, mostram-se
#                           no máximo JSC_OK_MOSTRA, com a conta das omitidas e
#                           o comando para as ver todas. Fica em poucos KB
#                           quaisquer que sejam os anos e o número de cópias.
# Ambos em /home/campinense/, fora da raiz web.
#
# A TRANCA, E A TRANCA ABANDONADA
# mkdir, que é atómico, e lá dentro ficam o PID e o instante de arranque. Uma
# execução que encontre a tranca tomada pergunta duas coisas: o processo ainda
# existe, e há quanto tempo é que a tranca está lá? Se o processo existir e a
# tranca for recente, é uma execução legítima a correr — linha no registo e
# sai com 0, sem email. Se o processo já não existir, ou a tranca tiver mais
# de JSC_TRANCA_HORAS horas, é uma tranca abandonada por uma falha: aí GRITA
# no canal de erros e sai com 7. Na versão anterior deste guião uma tranca
# abandonada bloqueava as cópias todos os dias, em silêncio e com código 0.
# A tranca não é removida automaticamente: remover a tranca de um processo
# que ainda esteja vivo seria pior do que o problema.
#
# INTERRUPÇÕES
# INT, TERM e HUP escrevem no registo, avisam no canal de erros e libertam a
# tranca. Não apagam nada: o que está na pasta de cópias não é deste guião
# para apagar. Se o sinal chegar durante a escrita de uma cópia pode ficar um
# .tmp em conteudo/ — o jsc_bk_escrever() escreve no .tmp e só depois promove
# com rename. O registo avisa e a execução seguinte mostra-o na fotografia.
# =====================================================================

PHP=/opt/cpanel/ea-php83/root/usr/bin/php
BK=/home/campinense/novo.campinense.pt/api/backup.php
DIR=/home/campinense/jsc-backups
LOG=/home/campinense/jsc-backup.log
ULTIMA=/home/campinense/jsc-backup-ultima.txt
TRANCA=/home/campinense/jsc-backup.tranca

# Corte do registo: acima de JSC_LOG_MAX linhas, ficam as últimas
# JSC_LOG_GUARDA. A 8 linhas por dia, 2200 linhas são cerca de nove meses.
JSC_LOG_MAX=2600
JSC_LOG_GUARDA=2200

# Quantas linhas "OK" da verificação profunda vão para o jsc-backup-ultima.txt.
# As de ERRO NUNCA são omitidas, nem o resumo: o que se corta é só a parte
# repetitiva. Medido: cada linha OK pesa 105 bytes, e com as eliminações
# desligadas o ficheiro cresceria 39 KB por ano a uma publicação por dia.
# O tamanho nunca seria o problema; o problema era um ERRO perdido no meio de
# milhares de linhas OK, que é esconder um erro à conta de o ter escrito.
JSC_OK_MOSTRA=40
# E um tecto para a lista de cópias novas da secção 4. A lista das PERDIDAS
# tem um tecto muito mais alto, porque é o alarme: trunca-se ao fim de 500
# com a conta à vista, nunca em silêncio.
JSC_NOVAS_MOSTRA=40
JSC_PERDIDAS_MOSTRA=500

# Acima disto, uma tranca ainda lá é tranca abandonada. Uma execução normal
# leva menos de um minuto; seis horas é folga de sobra.
JSC_TRANCA_HORAS=6

# O canal de erros do cron, guardado à parte ANTES de qualquer redirecção.
#
# Isto não é zelo: as secções do trabalho correm dentro de grupos
# { ... } >> "$ULTIMA" 2>&1, e um sinal que chegue a meio de uma delas faz o
# trap correr COM essa redirecção activa. Medido: o aviso de interrupção saía
# para o jsc-backup-ultima.txt e o canal de erros ficava com 0 bytes — ou
# seja, o cPanel não mandava email precisamente no caso em que mais faz falta.
# Com o descritor 3 preso ao stderr original, o aviso chega sempre ao cron.
exec 3>&2

# O filtro das linhas OK, guardado numa variável como os programas de PHP: um
# programa de awk escrito à mão dentro de um grupo { } obrigava a escapar as
# aspas simples, e foi assim que parti a sintaxe deste guião uma vez.
FILTRA_OK='
  /^OK .*conteudo\// { ok++; if (ok <= max) print; else omitidas++; next }
  { print }
  END { if (omitidas > 0)
          print "(… e mais " omitidas " linha(s) OK omitidas; nenhuma de ERRO foi omitida)" }
'

AGORA_TXT() { date '+%Y-%m-%dT%H:%M:%S%z' 2>/dev/null || echo '(sem data)'; }
reg()    { echo "$(AGORA_TXT) $*" >> "$LOG" 2>/dev/null; }
# alerta() escreve nos dois sítios: no registo, para a história, e no canal de
# erros, que é o que faz o cPanel mandar o email.
alerta() { reg "$*"; echo "$*" >&3; }

# ---- a tranca, antes de qualquer decisão ----------------------------
if mkdir "$TRANCA" 2>/dev/null; then
  echo "$$" > "$TRANCA/pid" 2>/dev/null
  date '+%s' > "$TRANCA/inicio" 2>/dev/null
else
  # A tranca está tomada. Legítima ou abandonada?
  PID_T=$(cat "$TRANCA/pid" 2>/dev/null)
  INI_T=$(cat "$TRANCA/inicio" 2>/dev/null)
  AGORA_S=$(date '+%s' 2>/dev/null)
  VIVO=desconhecido
  case "$PID_T" in
    ''|*[!0-9]*) PID_T="(sem pid)" ;;
    *) if kill -0 "$PID_T" 2>/dev/null; then VIVO=sim; else VIVO=nao; fi ;;
  esac
  # Os dois valores validados um a um. Juntá-los num só case com dois pontos
  # pelo meio não apanhava o caso do ficheiro 'inicio' em falta: a idade saía
  # como 29 milhões de minutos, porque o INI_T vazio conta como zero. O
  # veredicto estava certo e o número era absurdo — medido.
  IDADE=desconhecida
  case "$INI_T" in
    ''|*[!0-9]*) : ;;
    *) case "$AGORA_S" in
         ''|*[!0-9]*) : ;;
         *) IDADE=$(( (AGORA_S - INI_T) / 60 )) ;;
       esac ;;
  esac
  VELHA=nao
  case "$IDADE" in
    desconhecida) ;;
    *) [ "$IDADE" -gt $((JSC_TRANCA_HORAS * 60)) ] && VELHA=sim ;;
  esac
  if [ "$VIVO" = sim ] && [ "$VELHA" = nao ]; then
    reg "saltei: execucao legitima em curso (pid $PID_T, ha ${IDADE} min)"
    reg "  (se isto se repetir todos os dias, a tranca esta presa: ver $TRANCA)"
    exit 0
  fi
  alerta "JSC backup diario: TRANCA ABANDONADA em $(AGORA_TXT)"
  case "$IDADE" in
    desconhecida) QUANDO="idade desconhecida (sem o ficheiro inicio)" ;;
    *) QUANDO="existe ha ${IDADE} min" ;;
  esac
  alerta "  $TRANCA: $QUANDO; pid $PID_T; processo vivo: $VIVO"
  alerta "  Nenhuma copia foi feita hoje, e nao sera feita enquanto a tranca ficar."
  alerta "  Confirme que nao ha nada a correr e remova-a a mao:"
  alerta "    rm -f $TRANCA/pid $TRANCA/inicio && rmdir $TRANCA"
  alerta "  registo: $LOG   detalhe: $ULTIMA"
  exit 7
fi

TMP=$(mktemp -d 2>/dev/null) || TMP=""
limpar() {
  [ -n "$TMP" ] && rm -rf "$TMP"
  rm -f "$TRANCA/pid" "$TRANCA/inicio" 2>/dev/null
  rmdir "$TRANCA" 2>/dev/null
}
interrompido() {
  reg "INTERROMPIDO por $1 — nada foi apagado"
  reg "  pode ter ficado um .tmp em $DIR/conteudo (ver a fotografia da proxima execucao)"
  reg "fim INTERROMPIDO"
  echo "JSC backup diario: INTERROMPIDO por $1 em $(AGORA_TXT)" >&3
  echo "  a copia de hoje pode nao estar feita. registo: $LOG" >&3
  echo "  detalhe: $ULTIMA" >&3
  limpar
  exit 130
}
trap 'limpar' EXIT
trap 'interrompido INT'  INT
trap 'interrompido TERM' TERM
trap 'interrompido HUP'  HUP

# ---- pré-condições ---------------------------------------------------
parar() {
  alerta "JSC backup diario: NAO CORREU em $(AGORA_TXT)"
  alerta "  $1"
  alerta "  registo: $LOG"
  reg "fim NAO CORREU"
  exit 2
}
[ -n "$TMP" ] && [ -d "$TMP" ] || parar "nao foi possivel criar a pasta temporaria"
[ -x "$PHP" ] || parar "nao encontrei o PHP 8.3 em $PHP"
[ -f "$BK" ]  || parar "nao encontrei o $BK"
# A pasta TEM de existir já. O --iniciar não é passado de propósito: uma
# tarefa diária não semeia pastas de cópias por aí se alguém mover o site.
[ -d "$DIR" ] || parar "a pasta de copias nao existe: $DIR (nao a crio daqui)"

# ---- o manifesto, validado a sério ----------------------------------
# Contar as entradas não basta. Na versão anterior, um manifesto ilegível
# devolvia -1 antes e -1 depois, e -1 não é menor que -1: a execução passava
# como correcta. Agora o manifesto é VALIDADO — é JSON, tem a lista de
# entradas, e todas as entradas têm nome de ficheiro — e um manifesto
# inválido impede o arranque.
VALIDA='$f = $argv[1] . "/manifesto.json";
if (!is_file($f))            { echo "erro|nao existe"; exit(1); }
$b = @file_get_contents($f);
if ($b === false)            { echo "erro|existe mas nao se consegue ler"; exit(1); }
if (trim($b) === "")         { echo "erro|esta vazio (0 bytes uteis)"; exit(1); }
$m = @json_decode($b, true);
if (!is_array($m))           { echo "erro|nao e JSON valido (", strlen($b), " bytes)"; exit(1); }
if (!isset($m["entradas"]) || !is_array($m["entradas"])) { echo "erro|sem a lista de entradas"; exit(1); }
$n = count($m["entradas"]); $maus = 0;
foreach ($m["entradas"] as $e) {
  if (!is_array($e) || !isset($e["ficheiro"]) || !is_string($e["ficheiro"]) || $e["ficheiro"] === "") $maus++;
}
if ($maus > 0) { echo "erro|", $maus, " de ", $n, " entrada(s) sem nome de ficheiro"; exit(1); }
echo "ok|", $n, "|", strlen($b);
exit(0);'

MAN_ANTES=$("$PHP" -r "$VALIDA" "$DIR" 2>/dev/null)
RMA=$?
case "$MAN_ANTES" in
  ok\|*) MAN_N_ANTES=$(echo "$MAN_ANTES" | cut -d'|' -f2) ;;
  *) parar "o manifesto NAO esta valido ANTES de comecar: ${MAN_ANTES#erro|} — nao mexo em nada" ;;
esac
[ "$RMA" -eq 0 ] || parar "a validacao do manifesto saiu com o codigo $RMA"

# ---- fotografia da pasta de cópias ----------------------------------
FOTO='$dir = $argv[1]; $fora = [];
$it = new RecursiveIteratorIterator(
  new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
  RecursiveIteratorIterator::SELF_FIRST);
foreach ($it as $f) {
  $p = substr($f->getPathname(), strlen($dir) + 1);
  if ($f->isDir()) { $fora[] = $p . "|DIR"; continue; }
  $fora[] = $p . "|" . $f->getSize() . "|" . hash_file("sha256", $f->getPathname());
}
sort($fora);
echo implode("\n", $fora), "\n";'

fotografar() {   # $1 = ficheiro de destino, $2 = rótulo
  "$PHP" -r "$FOTO" "$DIR" > "$1" 2> "$1.erro"
  rf=$?
  if [ "$rf" -ne 0 ] || [ -s "$1.erro" ] || [ ! -s "$1" ]; then
    reg "  fotografia $2: FALHOU (codigo $rf)"
    [ -s "$1.erro" ] && reg "    $(head -1 "$1.erro")"
    return 1
  fi
  return 0
}

# Tira do ficheiro $1 as linhas que não aparecem em $2, e põe o resultado em
# $3. O grep devolve 0 quando encontrou linhas, 1 quando não encontrou
# nenhuma — as duas são respostas — e 2 ou mais quando falhou. Na versão
# anterior um "|| true" apagava essa diferença, e um erro de leitura passava
# por "não há diferenças".
so_em_um() {   # $1 = onde procurar, $2 = padrões, $3 = saída
  grep -vxF -f "$2" "$1" > "$3" 2> "$3.erro"
  rg=$?
  if [ "$rg" -gt 1 ]; then
    reg "  comparacao das fotografias: FALHOU (grep saiu com $rg)"
    [ -s "$3.erro" ] && reg "    $(head -1 "$3.erro")"
    return 1
  fi
  return 0
}

# wc -l também pode falhar. Um número vazio num [ -gt ] é um erro de sintaxe
# silencioso, e um erro de sintaxe silencioso é uma verificação que não houve.
contar() {   # $1 = ficheiro;  escreve o numero, ou nada se falhar
  n=$(wc -l < "$1" 2>/dev/null)
  rc=$?
  case "$n" in
    ''|*[!0-9\ ]*) return 1 ;;
  esac
  [ "$rc" -eq 0 ] || return 1
  echo "$n" | tr -d ' '
  return 0
}

# ---- o trabalho ------------------------------------------------------
R1=0; R2=0; R3=0; RC=0
reg "inicio (pid $$, php $("$PHP" -r 'echo PHP_VERSION;' 2>/dev/null), manifesto $MAN_N_ANTES entradas)"

{
  echo "===== $(AGORA_TXT) ====="
  echo "sistema ..: $(date '+%Z %z' 2>/dev/null)"
  echo "php ......: $("$PHP" -r 'echo PHP_VERSION, " tz=", date_default_timezone_get(), " memory_limit=", ini_get("memory_limit");')"
  echo "pasta ....: $DIR"
  echo "manifesto : $MAN_ANTES"
  echo
} > "$ULTIMA" 2>&1

FOTO_OK=1
fotografar "$TMP/antes" "de antes" || FOTO_OK=0
if [ "$FOTO_OK" -eq 1 ]; then
  grep -v '^manifesto\.json|' "$TMP/antes" > "$TMP/antes.copias" 2>/dev/null
  [ $? -gt 1 ] && FOTO_OK=0
fi

# O código de saída é capturado AQUI, não lido de volta do ficheiro: um grupo
# { } corre na shell actual, logo o R1 sobrevive à redirecção.
{
  echo "===== 1. CRIAR AS COPIAS ====="
  "$PHP" "$BK" --conteudo --etiqueta cron --por cron-diario --destino "$DIR"
  R1=$?
  echo "codigo: $R1"
} >> "$ULTIMA" 2>&1

sed -n 's/^estado actual: /copia actual: /p;s/^estado anterior à última publicação: /copia anterior: /p' \
    "$ULTIMA" | while IFS= read -r L; do reg "  $L"; done
case "$R1" in
  0) : ;;
  4) reg "  SEM ESPACO EM DISCO: nada foi escrito (codigo 4)" ;;
  5) reg "  FALHA DE ESCRITA: ver o $ULTIMA (codigo 5)" ;;
  *) reg "  a criacao falhou com o codigo $R1" ;;
esac

# A saída vai para um ficheiro à parte, o código é capturado, e só depois é
# que ela é filtrada para o relatório. Filtrar com um pipe directo
# (… | awk … >> "$ULTIMA") perdia o código de saída da ferramenta, que é o
# erro que já se corrigiu uma vez neste guião.
"$PHP" "$BK" --verificar --profundo --destino "$DIR" > "$TMP/ver.txt" 2>&1
R2=$?
VOK=$(grep -c '^OK .*conteudo/'   "$TMP/ver.txt" 2>/dev/null)
VERR=$(grep -c '^ERRO .*conteudo/' "$TMP/ver.txt" 2>/dev/null)
{
  echo
  echo "===== 2. VERIFICACAO PROFUNDA ====="
  echo "${VOK:-0} copia(s) ok, ${VERR:-0} com erro. Todas as linhas de ERRO aparecem"
  echo "abaixo; das linhas OK mostram-se no maximo $JSC_OK_MOSTRA, por serem iguais entre si."
  echo "Para as ver todas, a qualquer momento:"
  echo "  $PHP $BK --verificar --profundo --destino $DIR"
  echo
  # Preserva a ordem original e deixa passar TUDO o que nao seja uma linha OK
  # por copia: os ERRO, o resumo, as linhas em branco, um aviso do PHP. Se o
  # awk faltar ou falhar, sai a saida inteira — nunca menos do que isso.
  awk -v max="$JSC_OK_MOSTRA" "$FILTRA_OK" "$TMP/ver.txt" 2>/dev/null \
    || cat "$TMP/ver.txt"
  echo "codigo: $R2"
} >> "$ULTIMA" 2>&1
# Contadas por prefixo, não pela frase do resumo, e contadas na saída crua da
# ferramenta — não no relatório já filtrado. O grep -c imprime 0 e sai com 1
# quando não encontra nada: um "|| echo 0" aqui acrescentava um segundo zero e
# partia a linha do registo em duas — medido.
reg "  verificacao: ${VOK:-0} copia(s) ok, ${VERR:-0} com erro (codigo $R2)"

# A saída vai para um ficheiro à parte, como já acontece na secção 2, e os
# valores são lidos DESSE ficheiro — não do $ULTIMA.
#
# Porquê: o $ULTIMA contém, a esta altura, a saída das três secções. O
# doRelatorio() faz grep -m1 a partir do princípio do ficheiro, e por isso o
# valor que ele devolve é a PRIMEIRA linha do relatório inteiro que comece
# por aquela palavra — não necessariamente a do relatório da secção 3.
#
# Hoje não colide: medido, as quatro linhas procuradas só existem na saída do
# --relatorio. Mas é uma garantia que depende de nenhuma das outras duas
# ferramentas vir a imprimir uma linha começada por "cópias", "espaço
# ocupado", "eliminações" ou "disco livre" — e já há um "disco livre ...:" no
# --onde do api/backup.php, que hoje não é chamado daqui. Basta alguém
# acrescentar essa linha a outra saída para o registo diário passar a mostrar
# um número errado, em silêncio.
#
# É a mesma correcção que a secção 2 já levou, e pela mesma razão: ler o que
# se quer, do sítio onde só isso está.
"$PHP" "$BK" --relatorio --destino "$DIR" > "$TMP/rel.txt" 2>&1
R3=$?
{
  echo
  echo "===== 3. ESTADO ====="
  cat "$TMP/rel.txt"
  echo "codigo: $R3"
} >> "$ULTIMA" 2>&1
# Cada valor vem do que está DEPOIS dos dois pontos, em vez de uma expressão
# que tem de acertar nos pontinhos de preenchimento.
doRelatorio() { grep -m1 "^$1" "$TMP/rel.txt" 2>/dev/null | cut -d: -f2- | sed 's/^ *//'; }
EST=$(doRelatorio 'cópias')
ESP=$(doRelatorio 'espaço ocupado')
ELI=$(doRelatorio 'eliminações')
LIV=$(doRelatorio 'disco livre')
reg "  estado: copias=${EST:-?} ocupado=${ESP:-?} livre=${LIV:-?} (relatorio codigo $R3)"
reg "  eliminacoes: ${ELI:-?}"
[ "$R3" -ne 0 ] && reg "  o --relatorio falhou com o codigo $R3: as linhas acima podem estar incompletas"

# ---- nenhuma cópia desapareceu nem mudou ----------------------------
{
  echo
  echo "===== 4. A PASTA, ANTES E DEPOIS ====="
} >> "$ULTIMA" 2>&1
if [ "$FOTO_OK" -eq 0 ]; then
  RC=5
  reg "  copias existentes: NAO VERIFICADO (a fotografia de antes falhou)"
  echo "a fotografia de antes falhou: nada aqui prova que as copias antigas estao intactas" >> "$ULTIMA"
elif ! fotografar "$TMP/depois" "de depois"; then
  RC=5
  reg "  copias existentes: NAO VERIFICADO (a fotografia de depois falhou)"
else
  grep -v '^manifesto\.json|' "$TMP/depois" > "$TMP/depois.copias" 2>/dev/null
  if [ $? -gt 1 ]; then
    RC=5
    reg "  copias existentes: NAO VERIFICADO (nao foi possivel separar o manifesto)"
  else
    COMP_OK=1
    if [ -s "$TMP/antes.copias" ]; then
      so_em_um "$TMP/antes.copias"  "$TMP/depois.copias" "$TMP/perdidas" || COMP_OK=0
      so_em_um "$TMP/depois.copias" "$TMP/antes.copias"  "$TMP/novas"    || COMP_OK=0
    else
      : > "$TMP/perdidas"
      cp "$TMP/depois.copias" "$TMP/novas" 2>/dev/null || COMP_OK=0
    fi
    NP=$(contar "$TMP/perdidas") || COMP_OK=0
    NN=$(contar "$TMP/novas")    || COMP_OK=0
    if [ "$COMP_OK" -eq 0 ]; then
      RC=5
      reg "  copias existentes: NAO VERIFICADO (a comparacao das fotografias falhou)"
    else
      MAN_DEPOIS=$("$PHP" -r "$VALIDA" "$DIR" 2>/dev/null)
      {
        echo "copias e ficheiros de proteccao — antes: $(contar "$TMP/antes.copias") depois: $(contar "$TMP/depois.copias")"
        echo "manifesto antes .: $MAN_ANTES"
        echo "manifesto depois : $MAN_DEPOIS"
        echo "(o manifesto.json em si muda todos os dias: o visto_em e reescrito)"
        echo "novas ($NN):"
        sed 's/^/  + /' "$TMP/novas" | head -n "$JSC_NOVAS_MOSTRA"
        [ "$NN" -gt "$JSC_NOVAS_MOSTRA" ] && echo "  (… e mais $((NN - JSC_NOVAS_MOSTRA)) nova(s))"
        echo "perdidas ou alteradas ($NP):"
        sed 's/^/  - /' "$TMP/perdidas" | head -n "$JSC_PERDIDAS_MOSTRA"
        [ "$NP" -gt "$JSC_PERDIDAS_MOSTRA" ] && echo "  (… e mais $((NP - JSC_PERDIDAS_MOSTRA)) perdida(s) — a conta completa e $NP)"
      } >> "$ULTIMA" 2>&1
      if [ "$NP" -gt 0 ]; then
        RC=6
        reg "  ALARME: $NP copia(s) desapareceram ou mudaram — ver o $ULTIMA"
      else
        reg "  copias existentes: todas intactas; $NN nova(s)"
      fi
      # O manifesto tem de continuar VALIDO, e pode crescer mas nunca encolher.
      case "$MAN_DEPOIS" in
        ok\|*)
          MAN_N_DEPOIS=$(echo "$MAN_DEPOIS" | cut -d'|' -f2)
          if [ "$MAN_N_DEPOIS" -lt "$MAN_N_ANTES" ]; then
            RC=6
            reg "  ALARME: o manifesto perdeu entradas ($MAN_N_ANTES -> $MAN_N_DEPOIS)"
          else
            reg "  manifesto: $MAN_N_ANTES -> $MAN_N_DEPOIS entradas, valido"
          fi ;;
        *)
          RC=6
          reg "  ALARME: o manifesto ficou INVALIDO: ${MAN_DEPOIS#erro|}" ;;
      esac
    fi
  fi
fi

# ---- o corte do registo ---------------------------------------------
# Feito aqui, com a tranca ainda na mão, e só se o corte der um ficheiro com
# o tamanho esperado. Um registo cortado a meio é pior do que um grande.
if [ -f "$LOG" ]; then
  NL=$(contar "$LOG")
  if [ -n "$NL" ] && [ "$NL" -gt "$JSC_LOG_MAX" ]; then
    if tail -n "$JSC_LOG_GUARDA" "$LOG" > "$TMP/log.novo" 2>/dev/null \
       && [ "$(contar "$TMP/log.novo")" = "$JSC_LOG_GUARDA" ]; then
      cat "$TMP/log.novo" > "$LOG" \
        && reg "  registo cortado: $NL -> $JSC_LOG_GUARDA linhas"
    else
      reg "  o corte do registo nao correu; fica com $NL linhas"
    fi
  fi
fi

# ---- o fecho ---------------------------------------------------------
# Em dia bom não sai nada: sem saída, o cPanel não manda email. Em dia mau
# sai o resumo no canal de erros, e é ele que faz o email chegar.
if [ "$R1" -eq 0 ] && [ "$R2" -eq 0 ] && [ "$R3" -eq 0 ] && [ "$RC" -eq 0 ]; then
  reg "fim OK (criacao $R1, verificacao $R2, relatorio $R3, copias $RC)"
  exit 0
fi

reg "fim FALHOU (criacao $R1, verificacao $R2, relatorio $R3, copias $RC)"
{
  echo "JSC backup diario FALHOU em $(AGORA_TXT)"
  echo "  criacao=$R1  verificacao=$R2  relatorio=$R3  copias=$RC"
  [ "$R1" -eq 4 ] && echo "  SEM ESPACO EM DISCO: a copia de hoje nao foi escrita."
  [ "$R1" -eq 5 ] && echo "  falha de escrita ao criar a copia."
  [ "$R1" -ne 0 ] && [ "$R1" -ne 4 ] && [ "$R1" -ne 5 ] && echo "  a criacao das copias falhou."
  [ "$R2" -ne 0 ] && echo "  a verificacao encontrou ${VERR:-?} copia(s) com problema."
  [ "$R3" -ne 0 ] && echo "  o --relatorio falhou: o estado da pasta nao foi lido."
  [ "$RC" -eq 5 ] && echo "  NAO FOI VERIFICADO se as copias antigas estao intactas."
  [ "$RC" -eq 6 ] && echo "  ALARME: perderam-se copias ou entradas do manifesto. NAO APAGUE NADA."
  echo "  registo: $LOG"
  echo "  detalhe: $ULTIMA"
} >&3

if [ "$RC" -ne 0 ]; then exit "$RC"; fi
if [ "$R1" -ne 0 ]; then exit "$R1"; fi
if [ "$R2" -ne 0 ]; then exit "$R2"; fi
exit "$R3"
