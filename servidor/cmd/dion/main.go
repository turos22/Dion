package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net"
	nethttp "net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/google/uuid"

	"github.com/turos22/Dion/servidor/internal/agenda"
	"github.com/turos22/Dion/servidor/internal/banco"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/config"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/email"
	dionhttp "github.com/turos22/Dion/servidor/internal/http"
	"github.com/turos22/Dion/servidor/internal/ia"
	"github.com/turos22/Dion/servidor/internal/limite"
	"github.com/turos22/Dion/servidor/internal/mcp"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"github.com/turos22/Dion/servidor/internal/tokens"
)

const uso = `uso:
  dion servir
  dion migrar
  dion saude
  dion conta criar --nome "<nome>" --email <email>
`

func main() {
	os.Exit(executar(os.Args[1:], os.Getenv, os.Stdout))
}

func executar(args []string, getenv func(string) string, saida io.Writer) int {
	if len(args) == 0 {
		fmt.Fprint(saida, uso)
		return 2
	}
	switch {
	case args[0] == "servir" && len(args) == 1:
		return comando(saida, getenv, servir)
	case args[0] == "migrar" && len(args) == 1:
		return comando(saida, getenv, migrar)
	case args[0] == "saude" && len(args) == 1:
		return saude(getenv, saida)
	case args[0] == "conta" && len(args) >= 2 && args[1] == "criar":
		return contaCriar(args[2:], getenv, saida)
	}
	fmt.Fprint(saida, uso)
	return 2
}

// saude consulta o próprio servidor; serve de healthcheck do contêiner.
func saude(getenv func(string) string, saida io.Writer) int {
	endereco := getenv("DION_ENDERECO")
	if endereco == "" {
		endereco = ":8080"
	}
	_, porta, err := net.SplitHostPort(endereco)
	if err != nil || porta == "" {
		fmt.Fprintln(saida, "erro: DION_ENDERECO inválido")
		return 1
	}
	cli := nethttp.Client{Timeout: 3 * time.Second}
	resp, err := cli.Get("http://" + net.JoinHostPort("127.0.0.1", porta) + "/api/v1/saude")
	if err != nil {
		fmt.Fprintln(saida, "erro: servidor inacessível")
		return 1
	}
	defer resp.Body.Close()
	var corpo struct {
		Status string `json:"status"`
	}
	if resp.StatusCode != nethttp.StatusOK ||
		json.NewDecoder(io.LimitReader(resp.Body, 1<<10)).Decode(&corpo) != nil || corpo.Status != "ok" {
		fmt.Fprintln(saida, "erro: servidor não saudável")
		return 1
	}
	return 0
}

func comando(saida io.Writer, getenv func(string) string, f func(context.Context, config.Config, io.Writer) error) int {
	cfg, err := config.Carregar(getenv)
	if err != nil {
		fmt.Fprintln(saida, "erro:", err)
		return 1
	}
	if err := f(context.Background(), cfg, saida); err != nil {
		fmt.Fprintln(saida, "erro:", err)
		return 1
	}
	return 0
}

func migrar(ctx context.Context, cfg config.Config, saida io.Writer) error {
	if err := banco.Migrar(ctx, cfg.BancoURL); err != nil {
		return errors.New("falha ao migrar o banco")
	}
	fmt.Fprintln(saida, "migrações aplicadas")
	return nil
}

func contaCriar(args []string, getenv func(string) string, saida io.Writer) int {
	fs := flag.NewFlagSet("conta criar", flag.ContinueOnError)
	fs.SetOutput(saida)
	nome := fs.String("nome", "", "nome do usuário")
	endereco := fs.String("email", "", "e-mail do usuário")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	if *nome == "" || *endereco == "" || fs.NArg() != 0 {
		fmt.Fprint(saida, uso)
		return 2
	}
	cfg, err := config.Carregar(getenv)
	if err != nil {
		fmt.Fprintln(saida, "erro:", err)
		return 1
	}
	if cfg.SMTPHost == "" || cfg.SMTPDe == "" {
		fmt.Fprintln(saida, "erro: DION_SMTP_HOST e DION_SMTP_DE são obrigatórias para criar conta; nada foi criado")
		return 1
	}
	ctx, cancelar := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancelar()
	pool, err := banco.Abrir(ctx, cfg.BancoURL)
	if err != nil {
		fmt.Fprintln(saida, "erro: falha ao conectar ao banco")
		return 1
	}
	defer pool.Close()
	rem := email.NovoSMTP(cfg.SMTPHost, cfg.SMTPPorta, cfg.SMTPUsuario, cfg.SMTPSenha, cfg.SMTPDe)
	svc := contas.NovoServico(pool, rem, cfg.URLPublica, time.Now)
	id, err := svc.CriarConta(ctx, *nome, *endereco)
	switch {
	case errors.Is(err, contas.ErrDuplicado):
		fmt.Fprintln(saida, "erro: e-mail já cadastrado")
		return 1
	case err != nil && id != uuid.Nil:
		fmt.Fprintf(saida, "conta criada (id %s), mas o e-mail de boas-vindas falhou; reenvie pelo fluxo de esqueci-senha\n", id)
		return 1
	case err != nil:
		fmt.Fprintln(saida, "erro: não foi possível criar a conta")
		return 1
	}
	fmt.Fprintf(saida, "conta criada; e-mail de boas-vindas enviado para %s\n", *endereco)
	return 0
}

func servir(ctx context.Context, cfg config.Config, _ io.Writer) error {
	log := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	if err := banco.Migrar(ctx, cfg.BancoURL); err != nil {
		return errors.New("falha ao migrar o banco")
	}
	pool, err := banco.Abrir(ctx, cfg.BancoURL)
	if err != nil {
		return errors.New("falha ao conectar ao banco")
	}
	defer pool.Close()

	rem := email.NovoDescartar(log)
	if cfg.SMTPHost != "" {
		rem = email.NovoSMTP(cfg.SMTPHost, cfg.SMTPPorta, cfg.SMTPUsuario, cfg.SMTPSenha, cfg.SMTPDe)
	}
	dep := dionhttp.Dependencias{Pool: pool, AtrasDeProxy: cfg.AtrasDeProxy,
		OrigensPermitidas: cfg.OrigensPermitidas, WebDir: cfg.WebDir}
	if len(cfg.GoogleClientIDs) > 0 {
		v, err := contas.NovoVerificadorGoogle(ctx, cfg.GoogleClientIDs)
		if err != nil {
			return err
		}
		dep.Google = v
	}
	dep.Contas = contas.NovoServico(pool, rem, cfg.URLPublica, time.Now)
	dep.Cadastros = cadastros.NovoRepositorio(pool)
	dep.Tarefas = tarefas.NovoServico(pool, dep.Cadastros, time.Now)
	dep.Calendario = calendario.NovaConsulta(pool, dep.Tarefas, time.Now)
	dep.Rotinas = rotinas.NovoRepositorio(pool)
	dep.Tokens = tokens.NovoRepositorio(pool, time.Now)
	repoIA := ia.NovoRepositorio(pool)
	ferr := ia.NovasFerramentas(pool, dep.Cadastros, dep.Calendario, dep.Rotinas, repoIA)
	dep.MCP = mcp.Handler(mcp.Dependencias{Pool: pool, Tokens: dep.Tokens, Ferramentas: ferr, Tarefas: dep.Tarefas,
		Cadastros: dep.Cadastros, Limite: limite.Novo(60, time.Minute, time.Now)})
	if cfg.IA != nil {
		claude := ia.NovoClaude(cfg.IA.Chave, cfg.IA.Esforco)
		dep.Chat = ia.NovoChat(pool, repoIA, claude, ferr, cfg.IA.TetoUSD, time.Now)
		dep.Sugestor = ia.NovoSugestor(pool, repoIA, claude, dep.Tarefas, cfg.IA.TetoUSD, time.Now)
		// Recomendações: esforço low sempre, independente do esforço configurado para o Chat.
		dep.Recomendador = ia.NovoRecomendador(pool, repoIA, ia.NovoClaude(cfg.IA.Chave, "low"), ferr, cfg.IA.TetoUSD, time.Now)
	} else {
		log.Info("IA desligada: ANTHROPIC_API_KEY ausente")
	}
	var clienteAgenda agenda.ClienteAgenda
	if cfg.GoogleAgenda != nil {
		clienteAgenda = agenda.NovoClienteGoogle(agenda.ConfigOAuth(cfg.GoogleAgenda, cfg.URLPublica), agenda.BaseGoogle)
	}
	dep.Integracao = agenda.NovaIntegracao(pool, cfg.GoogleAgenda, cfg.URLPublica, clienteAgenda, time.Now)
	var rec *agenda.Reconciliador
	if cfg.GoogleAgenda != nil {
		rec = agenda.NovoReconciliador(pool, dep.Calendario, dep.Integracao, clienteAgenda, time.Now)
		dep.Integracao.AoConectar(rec.Cutucar)
		dep.Cutucar = rec.Cutucar
	}

	srv := &nethttp.Server{
		Addr:              cfg.Endereco,
		Handler:           dionhttp.Montar(dep),
		ReadHeaderTimeout: 10 * time.Second,
	}
	sinal, parar := signal.NotifyContext(ctx, syscall.SIGINT, syscall.SIGTERM)
	defer parar()

	if rec != nil {
		go rec.Rodar(sinal, 5*time.Minute)
	}
	if dep.Recomendador != nil {
		go dep.Recomendador.Rodar(sinal, 10*time.Minute)
	}
	falha := make(chan error, 1)
	go func() { falha <- srv.ListenAndServe() }()
	log.Info("servidor iniciado", "endereco", cfg.Endereco)

	select {
	case err := <-falha:
		return err
	case <-sinal.Done():
	}
	log.Info("encerrando")
	fim, cancelar := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelar()
	if err := srv.Shutdown(fim); err != nil {
		return fmt.Errorf("shutdown: %w", err)
	}
	feito := make(chan struct{})
	go func() { dep.Contas.Aguardar(); close(feito) }()
	select {
	case <-feito:
	case <-fim.Done():
		log.Warn("e-mails em segundo plano não terminaram a tempo")
	}
	return nil
}
