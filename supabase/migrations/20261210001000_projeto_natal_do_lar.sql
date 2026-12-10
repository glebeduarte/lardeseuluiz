-- O projeto social "Natal das Crianças" passa a se chamar "Natal do Lar".
-- O slug continua natal-das-criancas para não quebrar links já divulgados de /projetos/.
update public.areas
   set nome = 'Natal do Lar'
 where slug = 'natal-das-criancas';
