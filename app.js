(() => {
  const $ = (id) => document.getElementById(id);
  const cards = $('cards');
  const search = $('search');
  const city = $('city');
  const categories = $('categories');
  const form = $('business-form');
  const status = $('form-status');
  const submit = $('submit-business');
  const photoInput = $('photo');
  const photoLabel = $('photo-label');
  let supabaseClient;
  let allBusinesses = [];
  let selectedCategory = 'Todas';

  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const unique = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const configured = () => window.SUPABASE_URL && window.SUPABASE_ANON_KEY &&
    !window.SUPABASE_URL.includes('COLE_AQUI') && !window.SUPABASE_ANON_KEY.includes('COLE_AQUI');

  function showStatus(message, type = 'info') {
    status.textContent = message;
    status.className = `form-status ${type}`;
    status.hidden = false;
  }

  function safeImage(url) {
    if (!url) return '';
    if (url.startsWith('fotos/')) return url;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' ? parsed.href : '';
    } catch { return ''; }
  }

  function renderChips() {
    categories.innerHTML = '';
    const cats = unique(allBusinesses.map(x => x.categoria));
    ['Todas', ...cats].forEach(cat => {
      const button = document.createElement('button');
      button.className = 'chip' + (selectedCategory === cat ? ' active' : '');
      button.textContent = cat;
      button.type = 'button';
      button.addEventListener('click', () => {
        selectedCategory = cat;
        renderChips();
        render();
      });
      categories.appendChild(button);
    });
  }

  function renderFilters() {
    const current = city.value;
    city.innerHTML = '<option value="">Todas as cidades</option>';
    unique(allBusinesses.map(x => x.cidade)).forEach(value => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      city.appendChild(option);
    });
    if ([...city.options].some(o => o.value === current)) city.value = current;
  }

  function render() {
    const term = norm(search.value);
    const selectedCity = city.value;
    const filtered = allBusinesses.filter(x => {
      const hay = norm([x.nome, x.descricao, x.categoria, x.cidade, x.produtos].join(' '));
      return (!term || hay.includes(term)) && (!selectedCity || x.cidade === selectedCity) &&
        (selectedCategory === 'Todas' || x.categoria === selectedCategory);
    });
    $('count').textContent = `${filtered.length} ${filtered.length === 1 ? 'empreendedor encontrado' : 'empreendedores encontrados'}`;
    cards.innerHTML = '';
    if (!filtered.length) {
      cards.innerHTML = '<div class="empty">Nenhum empreendimento encontrado. Tente mudar os filtros.</div>';
      return;
    }
    filtered.forEach(x => {
      const article = document.createElement('article'); article.className = 'card';
      const photo = document.createElement('div'); photo.className = 'photo';
      const imageUrl = safeImage(x.foto_url || x.foto);
      if (imageUrl) {
        const img = document.createElement('img'); img.src = imageUrl; img.alt = 'Foto de ' + x.nome; img.loading = 'lazy';
        img.onerror = () => { photo.innerHTML = '<span class="photo-placeholder" aria-hidden="true">✳</span>'; };
        photo.appendChild(img);
      } else photo.innerHTML = '<span class="photo-placeholder" aria-hidden="true">✳</span>';
      const body = document.createElement('div'); body.className = 'card-body';
      const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = x.categoria || 'Empreendedorismo';
      const title = document.createElement('h3'); title.textContent = x.nome;
      const desc = document.createElement('p'); desc.textContent = x.descricao || x.produtos || 'Conheça este empreendimento local.';
      const meta = document.createElement('div'); meta.className = 'meta';
      const place = document.createElement('span'); place.textContent = '⌖ ' + (x.cidade || 'Cidade não informada'); meta.appendChild(place);
      if (x.whatsapp) {
        const number = String(x.whatsapp).replace(/\D/g, '');
        if (number.length >= 10) {
          const a = document.createElement('a'); a.className = 'contact'; a.textContent = 'WhatsApp ↗';
          a.href = 'https://wa.me/' + number; a.target = '_blank'; a.rel = 'noopener noreferrer'; meta.appendChild(a);
        }
      }
      body.append(tag, title, desc, meta); article.append(photo, body); cards.appendChild(article);
    });
  }

  async function loadBusinesses() {
    if (!configured()) {
      $('count').textContent = 'Configuração necessária';
      cards.innerHTML = '<div class="empty">O site ainda precisa ser conectado ao Supabase. Consulte o arquivo LEIA-ME.txt.</div>';
      return;
    }
    try {
      const { data, error } = await supabaseClient.from('empreendimentos').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      allBusinesses = data || [];
      renderFilters(); renderChips(); render();
    } catch (error) {
      console.error(error);
      cards.innerHTML = '<div class="empty">Não foi possível carregar os empreendimentos. Verifique a configuração do Supabase.</div>';
      $('count').textContent = 'Erro ao carregar';
    }
  }

  photoInput.addEventListener('change', () => {
    const file = photoInput.files[0];
    photoLabel.textContent = file ? file.name : 'Escolher foto (opcional)';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!configured() || !supabaseClient) {
      showStatus('O formulário ainda não está configurado. O responsável pelo site precisa concluir a configuração do Supabase.', 'error');
      return;
    }
    // Campo-isca simples para reduzir envios automatizados básicos.
    if (form.website.value.trim()) return;

    const values = Object.fromEntries(new FormData(form).entries());
    const file = photoInput.files[0];
    if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showStatus('Envie uma imagem JPG, PNG ou WebP.', 'error'); return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      showStatus('A foto deve ter no máximo 5 MB.', 'error'); return;
    }
    submit.disabled = true; submit.textContent = 'Enviando...';
    showStatus('Enviando cadastro. Aguarde...', 'info');
    let uploadedPath = null;
    try {
      let photoUrl = null;
      if (file) {
        const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[file.type];
        uploadedPath = `${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabaseClient.storage.from('fotos-empreendimentos').upload(uploadedPath, file, {
          cacheControl: '3600', upsert: false, contentType: file.type
        });
        if (uploadError) throw uploadError;
        const { data: publicData } = supabaseClient.storage.from('fotos-empreendimentos').getPublicUrl(uploadedPath);
        photoUrl = publicData.publicUrl;
      }
      const record = {
        nome: values.nome.trim(), categoria: values.categoria.trim(), cidade: values.cidade.trim(),
        descricao: values.descricao.trim(), produtos: values.produtos.trim() || null,
        whatsapp: values.whatsapp.replace(/\D/g, '') || null, foto_url: photoUrl
      };
      const { error: insertError } = await supabaseClient.from('empreendimentos').insert(record);
      if (insertError) throw insertError;
      form.reset(); photoLabel.textContent = 'Escolher foto (opcional)';
      showStatus('Cadastro publicado! O empreendimento já está disponível no catálogo.', 'success');
      await loadBusinesses();
      $('empreendedores').scrollIntoView({ behavior: 'smooth' });
    } catch (error) {
      console.error(error);
      // Se o cadastro falhar depois do upload, tenta remover a foto órfã.
      if (uploadedPath) await supabaseClient.storage.from('fotos-empreendimentos').remove([uploadedPath]);
      showStatus('Não foi possível concluir o cadastro. Confira os dados e tente novamente. Se persistir, verifique as políticas do Supabase.', 'error');
    } finally {
      submit.disabled = false; submit.textContent = 'Publicar empreendimento';
    }
  });

  search.addEventListener('input', render);
  city.addEventListener('change', render);

  if (configured() && window.supabase) {
    supabaseClient = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  }
  loadBusinesses();
})();
