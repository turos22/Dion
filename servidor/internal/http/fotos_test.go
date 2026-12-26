package http

import (
	"bytes"
	"io"
	nethttp "net/http"
	"testing"
)

func (c *cenario) foto(metodo, caminho, token, tipo string, corpo []byte, cab map[string]string) *nethttp.Response {
	c.t.Helper()
	req, err := nethttp.NewRequest(metodo, c.srv.URL+"/api/v1"+caminho, bytes.NewReader(corpo))
	if err != nil {
		c.t.Fatal(err)
	}
	if tipo != "" {
		req.Header.Set("Content-Type", tipo)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for k, v := range cab {
		req.Header.Set(k, v)
	}
	resp, err := nethttp.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	c.t.Cleanup(func() { resp.Body.Close() })
	return resp
}

func TestFotoSetorIdaEVolta(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	id := c.criarSetor(a, "CASA")
	if l := c.lista("GET", "/setores", a); l[0]["foto_versao"] != nil {
		t.Fatalf("sem foto: %v", l[0]["foto_versao"])
	}
	if r := c.foto("GET", "/setores/"+id+"/foto", a, "", nil, nil); r.StatusCode != 404 {
		t.Fatalf("sem foto GET: %d", r.StatusCode)
	}
	dados := []byte("\xff\xd8\xffjpeg")
	if r := c.foto("PUT", "/setores/"+id+"/foto", a, "image/jpeg", dados, nil); r.StatusCode != 204 {
		b, _ := io.ReadAll(r.Body)
		t.Fatalf("PUT: %d %s", r.StatusCode, b)
	}
	versao, _ := c.lista("GET", "/setores", a)[0]["foto_versao"].(string)
	if versao == "" {
		t.Fatal("foto_versao vazia")
	}
	r := c.foto("GET", "/setores/"+id+"/foto", a, "", nil, nil)
	b, _ := io.ReadAll(r.Body)
	if r.StatusCode != 200 || !bytes.Equal(b, dados) || r.Header.Get("Content-Type") != "image/jpeg" {
		t.Fatalf("GET: %d %q %s", r.StatusCode, b, r.Header.Get("Content-Type"))
	}
	if r.Header.Get("Cache-Control") != "private, max-age=31536000" {
		t.Fatalf("Cache-Control: %q", r.Header.Get("Cache-Control"))
	}
	etag := r.Header.Get("ETag")
	if etag != `"`+versao+`"` {
		t.Fatalf("ETag %q, versão %q", etag, versao)
	}
	if r := c.foto("GET", "/setores/"+id+"/foto", a, "", nil, map[string]string{"If-None-Match": etag}); r.StatusCode != 304 {
		t.Fatalf("If-None-Match: %d", r.StatusCode)
	}
	c.foto("PUT", "/setores/"+id+"/foto", a, "image/png", []byte("png"), nil)
	if nova := c.lista("GET", "/setores", a)[0]["foto_versao"]; nova == versao {
		t.Fatal("versão não mudou ao trocar")
	}
	if r := c.foto("DELETE", "/setores/"+id+"/foto", a, "", nil, nil); r.StatusCode != 204 {
		t.Fatalf("DELETE: %d", r.StatusCode)
	}
	if r := c.foto("GET", "/setores/"+id+"/foto", a, "", nil, nil); r.StatusCode != 404 {
		t.Fatalf("depois do DELETE: %d", r.StatusCode)
	}
}

func TestFotoSetorLimites(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	id := c.criarSetor(a, "CASA")
	grande := bytes.Repeat([]byte{1}, 1<<20+1)
	r := c.foto("PUT", "/setores/"+id+"/foto", a, "image/jpeg", grande, nil)
	b, _ := io.ReadAll(r.Body)
	if r.StatusCode != 413 || !bytes.Contains(b, []byte(`"foto_grande"`)) {
		t.Fatalf("grande: %d %s", r.StatusCode, b)
	}
	if r := c.foto("PUT", "/setores/"+id+"/foto", a, "image/jpeg", grande[:1<<20], nil); r.StatusCode != 204 {
		t.Fatalf("exatamente 1 MB: %d", r.StatusCode)
	}
	r = c.foto("PUT", "/setores/"+id+"/foto", a, "image/gif", []byte("gif"), nil)
	b, _ = io.ReadAll(r.Body)
	if r.StatusCode != 415 || !bytes.Contains(b, []byte(`"tipo_invalido"`)) {
		t.Fatalf("gif: %d %s", r.StatusCode, b)
	}
	if r := c.foto("PUT", "/setores/"+id+"/foto", a, "image/png", nil, nil); r.StatusCode != 400 {
		t.Fatalf("vazia: %d", r.StatusCode)
	}
	if r := c.foto("PUT", "/setores/"+id+"/foto", "", "image/png", []byte("x"), nil); r.StatusCode != 401 {
		t.Fatalf("sem token: %d", r.StatusCode)
	}
}

func TestFotoSetorDeOutroUsuario(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	id := c.criarSetor(a, "CASA")
	c.foto("PUT", "/setores/"+id+"/foto", a, "image/png", []byte("png"), nil)
	b := c.entrarComo("bia@exemplo.com")
	for _, m := range []string{"GET", "PUT", "DELETE"} {
		if r := c.foto(m, "/setores/"+id+"/foto", b, "image/png", []byte("x"), nil); r.StatusCode != 404 {
			t.Fatalf("%s de outro: %d", m, r.StatusCode)
		}
	}
}
