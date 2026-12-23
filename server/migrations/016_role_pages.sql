-- The Facebook Pages a saved role gives access to. A role with no rows leaves the person's Pages as they are.
CREATE TABLE access_template_pages (
  template_id UUID NOT NULL REFERENCES access_templates(id) ON DELETE CASCADE,
  page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  PRIMARY KEY (template_id, page_id)
);
