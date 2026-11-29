-- Formação: aprovação nas avaliações exige 70% de acerto em todas as avaliações.
-- Ajusta a nota mínima das avaliações existentes e recalcula as tentativas já enviadas.
update formacao.assessments set passing_score = 70 where passing_score is distinct from 70;
update formacao.assessment_attempts set passed = (score >= 70)
where submitted_at is not null and score is not null and passed is distinct from (score >= 70);
