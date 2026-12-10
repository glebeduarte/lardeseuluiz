-- O projeto social "Natal das Crianças" passa a se chamar "Natal do Lar",
-- com endereço novo em /projetos/natal-do-lar.
-- O endereço antigo /projetos/natal-das-criancas é redirecionado no vercel.json.
update public.areas
   set nome = 'Natal do Lar',
       slug = 'natal-do-lar'
 where slug = 'natal-das-criancas';
